import { supabase } from '@/lib/supabase';
import { getCentCmsClientAddons } from '@/lib/centCms';
import type { KitchenOrder, KitchenOrderItem, KitchenOrderSource, KitchenOrderStatus } from '@/types/pos';

export interface StoreKitchenConfig {
  storeId: string;
  storeName: string;
  isUnlocked: boolean;
  lockReason?: string;
  kdsPin: string;
  kdsToken: string;
  kdsAutoSendPos: boolean;
  slaWarningMinutes: number;
  slaDangerMinutes: number;
  customCategories: string[];
}

export async function getStoreKitchenConfig(storeId: string): Promise<StoreKitchenConfig | null> {
  if (!supabase || !storeId) return null;

  const { data, error } = await supabase
    .from('store_settings')
    .select('*')
    .eq('store_id', storeId)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  const unlockedList: string[] = Array.isArray(data.unlocked_features) ? data.unlocked_features : [];
  let isUnlocked = unlockedList.includes('kitchen_display');
  let lockReason: string | undefined;

  // Cek rekonsiliasi real-time ke CentPay CMS agar status suspend/expired langsung berlaku
  try {
    const cmsData = await getCentCmsClientAddons(storeId);
    if (cmsData?.client) {
      if (cmsData.client.is_active === false) {
        isUnlocked = false;
        lockReason = 'Akun toko ini sedang dinonaktifkan oleh administrator.';
      } else if (cmsData.client.is_subscription_expired === true) {
        isUnlocked = false;
        lockReason = 'Masa aktif langganan CentPOS toko ini telah berakhir.';
      } else if (Array.isArray(cmsData.addons)) {
        const kdsAddon = cmsData.addons.find((a) => a.addon_code === 'kitchen_display');
        if (kdsAddon) {
          isUnlocked = Boolean(kdsAddon.is_enabled);
          if (!isUnlocked) {
            lockReason = kdsAddon.reason || 'Lisensi add-on Kitchen Display System (KDS) tidak aktif atau kedaluwarsa.';
          }
        }
      }
    }
  } catch {
    // Jika CMS tidak dapat dijangkau, gunakan status unlocked_features dari Supabase toko
  }

  if (!isUnlocked && !lockReason) {
    lockReason = 'Modul Kitchen Display System (KDS) belum aktif untuk toko ini.';
  }

  return {
    storeId,
    storeName: data.store_name || 'CentPOS Toko',
    isUnlocked,
    lockReason,
    kdsPin: typeof data.kds_pin === 'string' && data.kds_pin.trim() ? data.kds_pin.trim() : '1234',
    kdsToken: typeof data.kds_token === 'string' ? data.kds_token.trim() : '',
    kdsAutoSendPos: data.kds_auto_send_pos === undefined || data.kds_auto_send_pos === null ? true : Boolean(data.kds_auto_send_pos),
    slaWarningMinutes: Math.max(1, Number(data.kds_sla_warning_min ?? 10)),
    slaDangerMinutes: Math.max(2, Number(data.kds_sla_danger_min ?? 15)),
    customCategories: Array.isArray(data.custom_categories) ? data.custom_categories : [],
  };
}

export function isValidKdsToken(config: StoreKitchenConfig, incomingToken?: string | null): boolean {
  const expected = config.kdsToken.trim();
  const provided = (incomingToken || '').trim();
  if (!expected) {
    // Jika token belum pernah di-set di database, izinkan pairing dengan storeId + PIN saja
    return true;
  }
  return provided === expected;
}

export function mapKitchenOrderRow(row: any): KitchenOrder {
  const rawItems = Array.isArray(row.items) ? row.items : [];
  const items: KitchenOrderItem[] = rawItems.map((it: any, idx: number) => ({
    id: String(it.id || `item-${idx}-${it.productId || 'x'}`),
    productId: String(it.productId || it.product_id || ''),
    productName: String(it.productName || it.product_name || 'Menu'),
    category: typeof it.category === 'string' && it.category.trim() ? it.category.trim() : 'Umum',
    quantity: Number(it.quantity || 1),
    note: typeof it.note === 'string' && it.note.trim() ? it.note.trim() : undefined,
    done: Boolean(it.done),
  }));

  const statusRaw = String(row.status || 'PENDING').toUpperCase();
  const status: KitchenOrderStatus =
    statusRaw === 'COOKING' || statusRaw === 'READY' || statusRaw === 'SERVED'
      ? statusRaw
      : 'PENDING';

  const source: KitchenOrderSource =
    String(row.source || 'POS').toUpperCase() === 'QR_ORDER' ? 'QR_ORDER' : 'POS';

  return {
    id: String(row.id),
    storeId: String(row.store_id),
    orderNumber: String(row.order_number || ''),
    source,
    tableName: String(row.table_name || 'Takeaway'),
    customerName: row.customer_name || undefined,
    note: row.note || undefined,
    items,
    status,
    createdAt: row.created_at || new Date().toISOString(),
    startedAt: row.started_at || null,
    readyAt: row.ready_at || null,
    servedAt: row.served_at || null,
    updatedAt: row.updated_at || row.created_at || new Date().toISOString(),
  };
}

export interface CreateKitchenOrderInput {
  storeId: string;
  orderNumber?: string;
  source?: KitchenOrderSource;
  tableName?: string;
  customerName?: string;
  note?: string;
  items: Array<{
    id?: string;
    productId: string;
    productName: string;
    category?: string;
    quantity: number;
    note?: string;
  }>;
}

export async function createKitchenOrderIfUnlocked(
  input: CreateKitchenOrderInput,
  skipUnlockCheck = false
): Promise<{ ok: boolean; order?: KitchenOrder; pendingMigration?: boolean; error?: string }> {
  if (!supabase) {
    return { ok: false, error: 'Supabase is not configured' };
  }

  if (!input.storeId || !Array.isArray(input.items) || input.items.length === 0) {
    return { ok: false, error: 'storeId dan minimal 1 item wajib diisi.' };
  }

  if (!skipUnlockCheck) {
    const config = await getStoreKitchenConfig(input.storeId);
    if (!config || !config.isUnlocked) {
      return { ok: false, error: config?.lockReason || 'Add-on KDS belum aktif.' };
    }
  }

  const normalizedItems: KitchenOrderItem[] = input.items
    .filter((it) => Number(it.quantity) > 0)
    .map((it, idx) => ({
      id: it.id || `ki-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      productId: String(it.productId || ''),
      productName: String(it.productName || 'Menu'),
      category: it.category?.trim() || 'Umum',
      quantity: Number(it.quantity),
      note: it.note?.trim() || undefined,
      done: false,
    }));

  if (normalizedItems.length === 0) {
    return { ok: false, error: 'Tidak ada item valid untuk dikirim ke dapur.' };
  }

  const orderNumber =
    input.orderNumber?.trim() ||
    `KDS-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;

  const { data, error } = await supabase
    .from('kitchen_orders')
    .insert({
      store_id: input.storeId,
      order_number: orderNumber,
      source: input.source === 'QR_ORDER' ? 'QR_ORDER' : 'POS',
      table_name: input.tableName?.trim() || 'Takeaway',
      customer_name: input.customerName?.trim() || null,
      note: input.note?.trim() || null,
      items: normalizedItems,
      status: 'PENDING',
    })
    .select('*')
    .single();

  if (error) {
    const msg = error.message || '';
    if (
      msg.includes('does not exist') ||
      msg.includes('Could not find the table') ||
      msg.includes('schema cache')
    ) {
      return { ok: false, pendingMigration: true, error: 'Tabel kitchen_orders belum dibuat di Supabase.' };
    }
    return { ok: false, error: msg };
  }

  return { ok: true, order: mapKitchenOrderRow(data) };
}
