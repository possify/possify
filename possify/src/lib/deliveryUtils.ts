import { getCentCmsClientAddons } from '@/lib/centCms';
import type { DeliveryFulfillmentStatus, DeliveryOrder } from '@/types/pos';

export interface StoreDeliveryConfig {
  isAddonUnlocked: boolean;
  isEnabled: boolean;
  flatFee: number;
  freeMinOrder: number;
  allowCod: boolean;
}

/**
 * Mengecek apakah Add-On `home_delivery` aktif untuk toko tertentu
 * (sinkron dengan CentPay CMS + fallback store_settings.unlocked_features).
 */
export async function resolveStoreDeliveryConfig(
  storeId: string,
  storeRow: Record<string, any> | null
): Promise<StoreDeliveryConfig> {
  const unlockedList: string[] = Array.isArray(storeRow?.unlocked_features)
    ? storeRow.unlocked_features
    : [];
  let isAddonUnlocked = unlockedList.includes('home_delivery');

  try {
    const cmsData = await getCentCmsClientAddons(storeId);
    if (cmsData?.client) {
      if (cmsData.client.is_active === false || cmsData.client.is_subscription_expired === true) {
        isAddonUnlocked = false;
      } else if (Array.isArray(cmsData.addons)) {
        const deliveryAddon = cmsData.addons.find((a) => a.addon_code === 'home_delivery');
        if (deliveryAddon) {
          isAddonUnlocked = Boolean(deliveryAddon.is_enabled);
        }
      }
    }
  } catch {
    // Fallback ke unlocked_features di Supabase toko jika CMS tidak terjangkau
  }

  const settingEnabled =
    storeRow?.enable_home_delivery === undefined || storeRow?.enable_home_delivery === null
      ? true
      : Boolean(storeRow.enable_home_delivery);

  return {
    isAddonUnlocked,
    isEnabled: isAddonUnlocked && settingEnabled,
    flatFee: Math.max(0, Number(storeRow?.delivery_flat_fee ?? 8000)),
    freeMinOrder: Math.max(0, Number(storeRow?.delivery_free_min_order ?? 50000)),
    allowCod:
      storeRow?.delivery_allow_cod === undefined || storeRow?.delivery_allow_cod === null
        ? true
        : Boolean(storeRow.delivery_allow_cod),
  };
}

const META_PREFIX = '__DLV_META__';

/**
 * Menyisipkan metadata pengiriman terstruktur di kolom `note` sebagai fallback aman
 * bila migrasi kolom `delivery_address` / `customer_phone` belum dijalankan di Supabase.
 */
export function encodeDeliveryNoteFallback(meta: {
  phone: string;
  address: string;
  fee: number;
  lat?: number | null;
  lng?: number | null;
  userNote?: string;
}): string {
  const payload = JSON.stringify({
    phone: meta.phone,
    address: meta.address,
    fee: meta.fee,
    lat: meta.lat ?? null,
    lng: meta.lng ?? null,
    note: meta.userNote || '',
  });
  return `${META_PREFIX}${payload}`;
}

export function extractDeliveryFields(row: Record<string, any>): {
  customerPhone: string;
  deliveryAddress: string;
  deliveryFee: number;
  deliveryLat: number | null;
  deliveryLng: number | null;
  cleanNote: string;
} {
  const rawNote = typeof row.note === 'string' ? row.note : '';
  let fallbackPhone = '';
  let fallbackAddr = '';
  let fallbackFee = 0;
  let fallbackLat: number | null = null;
  let fallbackLng: number | null = null;
  let cleanNote = rawNote;

  if (rawNote.startsWith(META_PREFIX)) {
    try {
      const parsed = JSON.parse(rawNote.slice(META_PREFIX.length));
      fallbackPhone = String(parsed.phone || '');
      fallbackAddr = String(parsed.address || '');
      fallbackFee = Number(parsed.fee || 0);
      fallbackLat = typeof parsed.lat === 'number' ? parsed.lat : null;
      fallbackLng = typeof parsed.lng === 'number' ? parsed.lng : null;
      cleanNote = String(parsed.note || '');
    } catch {
      // ignore parse failure
    }
  }

  return {
    customerPhone: (typeof row.customer_phone === 'string' && row.customer_phone.trim()) || fallbackPhone,
    deliveryAddress: (typeof row.delivery_address === 'string' && row.delivery_address.trim()) || fallbackAddr,
    deliveryFee: Number(row.delivery_fee ?? fallbackFee ?? 0),
    deliveryLat: typeof row.delivery_lat === 'number' ? row.delivery_lat : fallbackLat,
    deliveryLng: typeof row.delivery_lng === 'number' ? row.delivery_lng : fallbackLng,
    cleanNote,
  };
}

export function mapDeliveryOrderRow(row: Record<string, any>): DeliveryOrder {
  const extracted = extractDeliveryFields(row);
  const rawFulfill = String(row.fulfillment_status || 'new').toLowerCase();
  const fulfillmentStatus: DeliveryFulfillmentStatus =
    rawFulfill === 'cooking' ||
    rawFulfill === 'delivering' ||
    rawFulfill === 'completed' ||
    rawFulfill === 'cancelled'
      ? rawFulfill
      : 'new';

  const rawPayMethod = String(row.payment_method || 'online').toLowerCase();
  const paymentMethod: 'online' | 'cod' | 'cashier' =
    rawPayMethod === 'cod' ? 'cod' : rawPayMethod === 'cashier' ? 'cashier' : 'online';

  const rawPayStatus = String(row.payment_status || 'pending').toLowerCase();
  const paymentStatus: 'pending' | 'paid' | 'failed' | 'expired' =
    rawPayStatus === 'paid' || rawPayStatus === 'failed' || rawPayStatus === 'expired'
      ? rawPayStatus
      : 'pending';

  const isDelivery =
    String(row.order_type || '').toLowerCase() === 'delivery' ||
    String(row.table_number || '').toUpperCase() === 'DELIVERY';

  return {
    id: String(row.id),
    orderNumber: String(row.order_number || ''),
    storeId: String(row.store_id || ''),
    orderType: isDelivery ? 'delivery' : 'pickup',
    customerName: String(row.customer_name || 'Pelanggan'),
    customerPhone: extracted.customerPhone,
    deliveryAddress: extracted.deliveryAddress,
    deliveryLat: extracted.deliveryLat,
    deliveryLng: extracted.deliveryLng,
    note: extracted.cleanNote || undefined,
    items: Array.isArray(row.items) ? row.items : [],
    subtotal: Number(row.subtotal || 0),
    taxAmount: Number(row.tax_amount || 0),
    deliveryFee: extracted.deliveryFee,
    totalAmount: Number(row.total_amount || 0),
    paymentMethod,
    paymentStatus,
    fulfillmentStatus,
    syncedToTransaction: Boolean(row.synced_to_transaction),
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || row.created_at || new Date().toISOString(),
  };
}
