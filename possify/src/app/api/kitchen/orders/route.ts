import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import {
  createKitchenOrderIfUnlocked,
  getStoreKitchenConfig,
  isValidKdsToken,
  mapKitchenOrderRow,
} from '@/lib/kitchenAuth';
import type { KitchenOrderStatus } from '@/types/pos';

function isMissingKitchenTable(msg?: string): boolean {
  const lower = (msg || '').toLowerCase();
  return (
    lower.includes('does not exist') ||
    lower.includes('could not find the table') ||
    lower.includes('schema cache')
  );
}

/**
 * GET /api/kitchen/orders?storeId=...&token=...&mode=kds|owner
 */
export async function GET(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const storeId = (searchParams.get('storeId') || request.headers.get('x-store-id') || '').trim();
  const token = (searchParams.get('token') || request.headers.get('x-kds-token') || '').trim();
  const mode = (searchParams.get('mode') || 'kds').trim();

  if (!storeId) {
    return NextResponse.json({ error: 'storeId wajib disertakan.' }, { status: 400 });
  }

  const config = await getStoreKitchenConfig(storeId);
  if (!config) {
    return NextResponse.json({ error: 'Toko tidak ditemukan.' }, { status: 404 });
  }

  if (mode === 'kds') {
    if (!config.isUnlocked) {
      return NextResponse.json(
        {
          error: config.lockReason || 'Modul Kitchen Display System (KDS) tidak aktif.',
          code: 'ADDON_LOCKED',
        },
        { status: 403 }
      );
    }

    if (!isValidKdsToken(config, token)) {
      return NextResponse.json(
        {
          error: 'Sesi pairing dapur telah berakhir karena token di-reset. Silakan scan ulang QR Pairing.',
          code: 'TOKEN_INVALID',
        },
        { status: 401 }
      );
    }
  }

  // Ambil pesanan aktif (PENDING, COOKING, READY) dan riwayat SERVED hari ini (24 jam terakhir)
  const sinceIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('kitchen_orders')
    .select('*')
    .eq('store_id', storeId)
    .gte('created_at', sinceIso)
    .order('created_at', { ascending: true })
    .limit(150);

  if (error) {
    if (isMissingKitchenTable(error.message)) {
      return NextResponse.json({
        orders: [],
        pendingMigration: true,
        storeName: config.storeName,
        slaWarningMinutes: config.slaWarningMinutes,
        slaDangerMinutes: config.slaDangerMinutes,
        categories: ['Makanan', 'Minuman', 'Snack', ...config.customCategories],
      });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const orders = (data || []).map(mapKitchenOrderRow);

  // Kumpulkan daftar kategori unik untuk filter stasiun (Dapur vs Bar)
  const categorySet = new Set<string>(['Makanan', 'Minuman', 'Snack', ...config.customCategories]);
  orders.forEach((o) => {
    o.items.forEach((it) => {
      if (it.category && it.category.trim()) {
        categorySet.add(it.category.trim());
      }
    });
  });

  return NextResponse.json({
    orders,
    storeName: config.storeName,
    isUnlocked: config.isUnlocked,
    slaWarningMinutes: config.slaWarningMinutes,
    slaDangerMinutes: config.slaDangerMinutes,
    categories: Array.from(categorySet),
  });
}

/**
 * POST /api/kitchen/orders
 * Mengirim pesanan baru ke layar dapur dari POS Kasir atau QR Self-Order.
 */
export async function POST(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const storeId = typeof body.storeId === 'string' ? body.storeId.trim() : '';
    const result = await createKitchenOrderIfUnlocked(
      {
        storeId,
        orderNumber: body.orderNumber,
        source: body.source === 'QR_ORDER' ? 'QR_ORDER' : 'POS',
        tableName: body.tableName,
        customerName: body.customerName,
        note: body.note,
        items: Array.isArray(body.items) ? body.items : [],
      },
      Boolean(body.skipUnlockCheck)
    );

    if (!result.ok) {
      if (result.pendingMigration) {
        return NextResponse.json(
          { ok: false, pendingMigration: true, error: result.error },
          { status: 200 }
        );
      }
      return NextResponse.json({ error: result.error || 'Gagal mengirim tiket ke dapur.' }, { status: 400 });
    }

    return NextResponse.json({ ok: true, order: result.order });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Gagal membuat tiket dapur.' },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/kitchen/orders
 * Update status pesanan (PENDING -> COOKING -> READY -> SERVED), Recall, atau centang per item.
 */
export async function PATCH(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    const storeId = typeof body.storeId === 'string' ? body.storeId.trim() : '';
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    const mode = typeof body.mode === 'string' ? body.mode.trim() : 'kds';

    if (!orderId || !storeId) {
      return NextResponse.json({ error: 'orderId dan storeId wajib disertakan.' }, { status: 400 });
    }

    const config = await getStoreKitchenConfig(storeId);
    if (!config) {
      return NextResponse.json({ error: 'Toko tidak ditemukan.' }, { status: 404 });
    }

    if (mode === 'kds') {
      if (!config.isUnlocked) {
        return NextResponse.json(
          { error: config.lockReason || 'Add-on KDS tidak aktif.', code: 'ADDON_LOCKED' },
          { status: 403 }
        );
      }
      if (!isValidKdsToken(config, token)) {
        return NextResponse.json(
          { error: 'Token pairing tidak valid atau sudah di-reset.', code: 'TOKEN_INVALID' },
          { status: 401 }
        );
      }
    }

    const { data: existing, error: fetchErr } = await supabase
      .from('kitchen_orders')
      .select('*')
      .eq('id', orderId)
      .eq('store_id', storeId)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'Tiket pesanan tidak ditemukan.' }, { status: 404 });
    }

    const now = new Date().toISOString();
    const updatePayload: Record<string, any> = { updated_at: now };

    // 1. Toggle centang per item
    if (typeof body.toggleItemId === 'string' && body.toggleItemId.trim()) {
      const targetId = body.toggleItemId.trim();
      const currentItems = Array.isArray(existing.items) ? existing.items : [];
      const nextItems = currentItems.map((it: any, idx: number) => {
        const itId = String(it.id || `item-${idx}-${it.productId || 'x'}`);
        if (itId === targetId) {
          return { ...it, id: itId, done: !Boolean(it.done) };
        }
        return { ...it, id: itId };
      });
      updatePayload.items = nextItems;

      // Jika status masih PENDING dan ada item yang dicentang, otomatis naik ke COOKING
      if (existing.status === 'PENDING' && nextItems.some((it: any) => it.done)) {
        updatePayload.status = 'COOKING';
        updatePayload.started_at = existing.started_at || now;
      }
    }

    // 2. Perubahan status langsung (Mulai Masak / Siap Saji / Diantar / Recall)
    if (typeof body.status === 'string') {
      const nextStatus = body.status.trim().toUpperCase() as KitchenOrderStatus;
      if (['PENDING', 'COOKING', 'READY', 'SERVED'].includes(nextStatus)) {
        updatePayload.status = nextStatus;
        if (nextStatus === 'COOKING') {
          updatePayload.started_at = existing.started_at || now;
          updatePayload.served_at = null;
        } else if (nextStatus === 'READY') {
          updatePayload.started_at = existing.started_at || now;
          updatePayload.ready_at = now;
          updatePayload.served_at = null;
          // Tandai semua item done saat koki klik Siap Saji
          const currentItems = Array.isArray(existing.items) ? existing.items : [];
          updatePayload.items = currentItems.map((it: any) => ({ ...it, done: true }));
        } else if (nextStatus === 'SERVED') {
          updatePayload.ready_at = existing.ready_at || now;
          updatePayload.served_at = now;
        } else if (nextStatus === 'PENDING') {
          // Recall ke antrean baru
          updatePayload.served_at = null;
          updatePayload.ready_at = null;
        }
      }
    }

    const { data: updated, error: updateErr } = await supabase
      .from('kitchen_orders')
      .update(updatePayload)
      .eq('id', orderId)
      .eq('store_id', storeId)
      .select('*')
      .single();

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, order: mapKitchenOrderRow(updated) });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Gagal memperbarui status pesanan dapur.' },
      { status: 500 }
    );
  }
}
