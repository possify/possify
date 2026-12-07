import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { resolveStoreDeliveryConfig } from '@/lib/deliveryUtils';
import { getActiveStorePromotions } from '@/lib/promoServer';

export async function GET(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const storeId = searchParams.get('storeId') || 'default-store';

  const [{ data: storeData }, { data: productsData, error: prodError }] =
    await Promise.all([
      supabase
        .from('store_settings')
        .select('*')
        .eq('store_id', storeId)
        .maybeSingle(),
      supabase
        .from('products')
        .select('*')
        .eq('store_id', storeId)
        .order('name', { ascending: true }),
    ]);

  if (prodError) {
    return NextResponse.json({ error: prodError.message }, { status: 500 });
  }

  const heartbeatTime = storeData?.last_heartbeat_at || storeData?.updated_at;
  const isStoreOnline = heartbeatTime
    ? Date.now() - new Date(heartbeatTime).getTime() <= 150 * 1000 // Aktif dalam kurun waktu 2.5 menit
    : false;

  const hasOnlineConfig = Boolean(
    storeData?.enable_table_online_payment &&
      storeData?.midtrans_client_key?.trim() &&
      storeData?.midtrans_server_key?.trim()
  );

  const [deliveryConfig, promoData] = await Promise.all([
    resolveStoreDeliveryConfig(storeId, storeData || null),
    getActiveStorePromotions(storeId, storeData || null),
  ]);

  return NextResponse.json({
    store: {
      storeId,
      storeName: storeData?.store_name || 'CentPOS Toko',
      enableTax: Boolean(storeData?.enable_tax),
      taxPercent: Number(storeData?.tax_percent ?? 11),
      onlinePaymentEnabled: hasOnlineConfig,
      midtransClientKey: hasOnlineConfig ? storeData?.midtrans_client_key : '',
      midtransIsProduction: Boolean(storeData?.midtrans_is_production),
      isStoreOnline: Boolean(isStoreOnline),
      lastHeartbeatAt: storeData?.last_heartbeat_at || null,
      homeDeliveryEnabled: deliveryConfig.isEnabled,
      deliveryFlatFee: deliveryConfig.flatFee,
      deliveryFreeMinOrder: deliveryConfig.freeMinOrder,
      deliveryAllowCod: deliveryConfig.allowCod,
      promoCampaignsEnabled: promoData.isUnlocked,
    },
    promotions: promoData.promotions,
    products: (productsData || []).map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category || 'Lainnya',
      sellPrice: Number(p.sell_price || 0),
      stock: Number(p.stock || 0),
      unit: p.unit || 'pcs',
      image: typeof p.image === 'string' && p.image.trim() ? p.image.trim() : undefined,
      color: p.color || 'bg-emerald-500',
    })),
  });
}
