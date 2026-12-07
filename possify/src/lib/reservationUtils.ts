import { getCentCmsClientAddons } from '@/lib/centCms';
import type { ReservationPreOrderItem, ReservationStatus, TableReservation } from '@/types/pos';

export interface StoreReservationConfig {
  isAddonUnlocked: boolean;
  isTableLayoutUnlocked: boolean;
  isEnabled: boolean;
  requireDp: boolean;
  dpAmount: number;
  allowPreOrder: boolean;
  durationMinutes: number;
  openTime: string;
  closeTime: string;
  tables: ReservationTableOption[];
}

export interface ReservationTableOption {
  id: string;
  name: string;
  capacity: number | null;
  area: string;
  isBookable: boolean;
}

export const DEFAULT_RESERVATION_TABLES: ReservationTableOption[] = [
  { id: '01', name: 'Meja 01', capacity: 2, area: 'Indoor AC', isBookable: true },
  { id: '02', name: 'Meja 02', capacity: 4, area: 'Indoor AC', isBookable: true },
  { id: '03', name: 'Meja 03', capacity: 4, area: 'Dekat Jendela', isBookable: true },
  { id: '04', name: 'Meja 04', capacity: 6, area: 'Semi Outdoor', isBookable: true },
  { id: '05', name: 'Meja 05', capacity: 8, area: 'Ruang VIP / Grup', isBookable: true },
  { id: '06', name: 'Meja 06', capacity: 4, area: 'Outdoor', isBookable: true },
];

export const BASIC_TABLES_WITHOUT_LAYOUT: ReservationTableOption[] = [
  { id: '01', name: 'Meja 01', capacity: null, area: '', isBookable: true },
  { id: '02', name: 'Meja 02', capacity: null, area: '', isBookable: true },
  { id: '03', name: 'Meja 03', capacity: null, area: '', isBookable: true },
  { id: '04', name: 'Meja 04', capacity: null, area: '', isBookable: true },
  { id: '05', name: 'Meja 05', capacity: null, area: '', isBookable: true },
  { id: '06', name: 'Meja 06', capacity: null, area: '', isBookable: true },
];

export async function resolveStoreReservationConfig(
  storeId: string,
  storeRow: Record<string, any> | null
): Promise<StoreReservationConfig> {
  const unlockedList: string[] = Array.isArray(storeRow?.unlocked_features)
    ? storeRow.unlocked_features
    : [];
  let isAddonUnlocked = unlockedList.includes('table_reservation');
  let isTableLayoutUnlocked = unlockedList.includes('table_layout_config');

  try {
    const cmsData = await getCentCmsClientAddons(storeId);
    if (cmsData?.client) {
      if (cmsData.client.is_active === false || cmsData.client.is_subscription_expired === true) {
        isAddonUnlocked = false;
        isTableLayoutUnlocked = false;
      } else if (Array.isArray(cmsData.addons)) {
        const rsvAddon = cmsData.addons.find((a) => a.addon_code === 'table_reservation');
        if (rsvAddon) {
          isAddonUnlocked = Boolean(rsvAddon.is_enabled);
        }
        const layoutAddon = cmsData.addons.find((a) => a.addon_code === 'table_layout_config');
        if (layoutAddon) {
          isTableLayoutUnlocked = Boolean(layoutAddon.is_enabled);
        }
      }
    }
  } catch {
    // fallback ke store_settings.unlocked_features
  }

  const settingEnabled =
    storeRow?.enable_table_reservation === undefined || storeRow?.enable_table_reservation === null
      ? true
      : Boolean(storeRow.enable_table_reservation);

  // Resolusi daftar meja sesuai status Add-On Kelola Meja (table_layout_config)
  let resolvedTables: ReservationTableOption[] = BASIC_TABLES_WITHOUT_LAYOUT;
  if (isTableLayoutUnlocked) {
    const rawTables = Array.isArray(storeRow?.store_tables) ? storeRow.store_tables : [];
    const sanitized: ReservationTableOption[] = [];
    for (const t of rawTables) {
      const id = String(t?.id ?? '').trim();
      if (!id) continue;
      sanitized.push({
        id,
        name: String(t?.name ?? '').trim() || `Meja ${id}`,
        capacity: Math.max(1, Math.min(100, Math.floor(Number(t?.capacity) || 4))),
        area: typeof t?.area === 'string' && t.area.trim() ? t.area.trim() : 'Indoor AC',
        isBookable: t?.isBookable === undefined ? true : Boolean(t.isBookable),
      });
    }

    resolvedTables = sanitized.length > 0 ? sanitized : DEFAULT_RESERVATION_TABLES;
  }

  return {
    isAddonUnlocked,
    isTableLayoutUnlocked,
    isEnabled: isAddonUnlocked && settingEnabled,
    requireDp:
      storeRow?.reservation_require_dp === undefined || storeRow?.reservation_require_dp === null
        ? true
        : Boolean(storeRow.reservation_require_dp),
    dpAmount: Math.max(0, Number(storeRow?.reservation_dp_amount ?? 50000)),
    allowPreOrder:
      storeRow?.reservation_allow_preorder === undefined || storeRow?.reservation_allow_preorder === null
        ? true
        : Boolean(storeRow.reservation_allow_preorder),
    durationMinutes: Math.max(30, Number(storeRow?.reservation_duration_min ?? 120)),
    openTime:
      typeof storeRow?.reservation_open_time === 'string' && storeRow.reservation_open_time.trim()
        ? storeRow.reservation_open_time.trim()
        : '10:00',
    closeTime:
      typeof storeRow?.reservation_close_time === 'string' && storeRow.reservation_close_time.trim()
        ? storeRow.reservation_close_time.trim()
        : '21:00',
    tables: resolvedTables,
  };
}

export function parseTimeToMinutes(timeStr: string): number {
  const [hStr, mStr] = String(timeStr || '00:00').split(':');
  const h = Math.max(0, Math.min(23, Number(hStr) || 0));
  const m = Math.max(0, Math.min(59, Number(mStr) || 0));
  return h * 60 + m;
}

export function hasTimeOverlap(
  startA: string,
  durA: number,
  startB: string,
  durB: number
): boolean {
  const a0 = parseTimeToMinutes(startA);
  const a1 = a0 + Math.max(30, durA);
  const b0 = parseTimeToMinutes(startB);
  const b1 = b0 + Math.max(30, durB);
  return a0 < b1 && b0 < a1;
}

export function isMissingReservationsTableError(msg?: string): boolean {
  const lower = (msg || '').toLowerCase();
  return (
    lower.includes('does not exist') ||
    lower.includes('could not find the table') ||
    lower.includes('schema cache')
  );
}

export function mapReservationRow(row: Record<string, any>): TableReservation {
  const rawStatus = String(row.status || 'PENDING').toUpperCase();
  const status: ReservationStatus =
    rawStatus === 'CONFIRMED' ||
    rawStatus === 'SEATED' ||
    rawStatus === 'COMPLETED' ||
    rawStatus === 'NO_SHOW' ||
    rawStatus === 'CANCELLED'
      ? rawStatus
      : 'PENDING';

  const rawDepositStatus = String(row.deposit_payment_status || 'none').toLowerCase();
  const depositPaymentStatus: 'none' | 'pending' | 'paid' | 'failed' =
    rawDepositStatus === 'pending' || rawDepositStatus === 'paid' || rawDepositStatus === 'failed'
      ? rawDepositStatus
      : 'none';

  const preOrderItems: ReservationPreOrderItem[] = Array.isArray(row.pre_order_items)
    ? row.pre_order_items.map((it: any) => ({
        productId: String(it.productId || ''),
        productName: String(it.productName || 'Menu'),
        category: typeof it.category === 'string' ? it.category : 'Umum',
        quantity: Number(it.quantity || 1),
        sellPrice: Number(it.sellPrice || 0),
        subtotal: Number(it.subtotal || 0),
      }))
    : [];

  return {
    id: String(row.id),
    storeId: String(row.store_id || ''),
    bookingCode: String(row.booking_code || ''),
    customerName: String(row.customer_name || 'Tamu'),
    customerPhone: String(row.customer_phone || ''),
    partySize: Number(row.party_size || 2),
    tableId: String(row.table_id || '01'),
    tableName: String(row.table_name || `Meja ${row.table_id || '01'}`),
    reservationDate: String(row.reservation_date || ''),
    reservationTime: String(row.reservation_time || '19:00'),
    durationMinutes: Number(row.duration_minutes || 120),
    cookTiming: row.cook_timing === 'on_time' ? 'on_time' : 'on_arrival',
    preOrderItems,
    preOrderTotal: Number(row.pre_order_total || 0),
    depositAmount: Number(row.deposit_amount || 0),
    depositPaymentStatus,
    isPreOrderFullyPaid: Boolean(row.is_pre_order_fully_paid),
    status,
    note: typeof row.note === 'string' && row.note.trim() ? row.note.trim() : undefined,
    source: String(row.source || 'ONLINE').toUpperCase() === 'MANUAL' ? 'MANUAL' : 'ONLINE',
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || row.created_at || new Date().toISOString(),
  };
}
