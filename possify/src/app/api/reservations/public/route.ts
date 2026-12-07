import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import {
  isMissingReservationsTableError,
  resolveStoreReservationConfig,
} from '@/lib/reservationUtils';
import { getActiveStorePromotions } from '@/lib/promoServer';

/**
 * GET /api/reservations/public?storeId=...&date=YYYY-MM-DD
 * Mengambil konfigurasi reservasi toko, katalog menu Pre-Order, daftar meja, & slot yang sudah terpesan pada tanggal tersebut.
 */
export async function GET(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const storeId = (searchParams.get('storeId') || 'default-store').trim();
  const date = (searchParams.get('date') || new Date().toISOString().slice(0, 10)).trim();

  const [{ data: storeData }, { data: productsData }, { data: rsvRows, error: rsvErr }] =
    await Promise.all([
      supabase.from('store_settings').select('*').eq('store_id', storeId).maybeSingle(),
      supabase
        .from('products')
        .select('*')
        .eq('store_id', storeId)
        .order('name', { ascending: true }),
      supabase
        .from('table_reservations')
        .select('table_id, reservation_time, duration_minutes, status')
        .eq('store_id', storeId)
        .eq('reservation_date', date)
        .in('status', ['PENDING', 'CONFIRMED', 'SEATED']),
    ]);

  const [config, promoData] = await Promise.all([
    resolveStoreReservationConfig(storeId, storeData || null),
    getActiveStorePromotions(storeId, storeData || null),
  ]);

  const hasOnlineConfig = Boolean(
    storeData?.enable_table_online_payment &&
      storeData?.midtrans_client_key?.trim() &&
      storeData?.midtrans_server_key?.trim()
  );

  const bookedSlots =
    rsvErr && isMissingReservationsTableError(rsvErr.message)
      ? []
      : (rsvRows || []).map((r: any) => ({
          tableId: String(r.table_id),
          reservationTime: String(r.reservation_time),
          durationMinutes: Number(r.duration_minutes || config.durationMinutes),
          status: String(r.status || 'CONFIRMED'),
        }));

  return NextResponse.json({
    store: {
      storeId,
      storeName: storeData?.store_name || 'CentPOS Toko',
      address: storeData?.address || '',
      phone: storeData?.phone || '',
      isAddonUnlocked: config.isAddonUnlocked,
      isTableLayoutUnlocked: config.isTableLayoutUnlocked,
      isEnabled: config.isEnabled,
      requireDp: config.requireDp,
      dpAmount: config.dpAmount,
      allowPreOrder: config.allowPreOrder,
      durationMinutes: config.durationMinutes,
      openTime: config.openTime,
      closeTime: config.closeTime,
      onlinePaymentEnabled: hasOnlineConfig,
      midtransClientKey: hasOnlineConfig ? storeData?.midtrans_client_key : '',
      midtransIsProduction: Boolean(storeData?.midtrans_is_production),
    },
    tables: config.tables.filter((t) => t.isBookable !== false),
    promotions: promoData.promotions,
    bookedSlots,
    pendingMigration: Boolean(rsvErr && isMissingReservationsTableError(rsvErr.message)),
    products: (productsData || []).map((p: any) => ({
      id: p.id,
      name: p.name,
      category: p.category || 'Lainnya',
      sellPrice: Number(p.sell_price || 0),
      stock: Number(p.stock || 0),
      unit: p.unit || 'pcs',
      image: typeof p.image === 'string' && p.image.trim() ? p.image.trim() : undefined,
      color: p.color || 'bg-violet-500',
    })),
  });
}
