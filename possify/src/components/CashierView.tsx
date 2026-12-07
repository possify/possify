'use client';

import React, { useState, useMemo, useRef } from 'react';
import { 
  Search, 
  Plus, 
  Minus, 
  Trash2, 
  CreditCard, 
  QrCode, 
  Banknote, 
  ArrowRight, 
  ShoppingBag, 
  User, 
  Percent, 
  RotateCcw,
  Sparkles,
  Barcode,
  Upload,
  Lock,
  WifiOff,
  LayoutGrid,
  Check,
  Clock,
  Utensils,
  ChevronRight,
  CheckCircle2,
  Bookmark,
  Flame,
  ChefHat,
  CalendarCheck,
  Tag,
  Ticket,
  MessageSquare
} from 'lucide-react';
import { 
  Product, 
  CartItem, 
  Category, 
  StoreSettings, 
  Transaction, 
  PaymentMethod, 
  CustomerTier, 
  Ingredient,
  StoreTable,
  TableStatus,
  TableReservation,
  StorePromotion,
  CashierShift
} from '../types/pos';
import { formatCurrency, generateInvoiceNumber } from '../utils/format';
import {
  calculateCartPromotions,
  getBestAutoPromoForProduct,
  isPromoActiveToday,
} from '../lib/promoUtils';
import { UpgradeModal } from './UpgradeModal';
import { CategoryFilterBar } from './CategoryFilterBar';
import { useDialog } from './DialogProvider';

interface CashierViewProps {
  products: Product[];
  ingredients?: Ingredient[];
  onUpdateProductStock: (productId: string, quantityDeducted: number) => void;
  onSaveTransaction: (transaction: Transaction) => void;
  settings: StoreSettings;
  onSaveSettings?: (settings: StoreSettings) => void;
  onOpenReceipt: (transaction: Transaction) => void;
  isOffline?: boolean;
  storeId?: string;
  activeShift?: CashierShift | null;
  onOpenFinanceTab?: () => void;
  isOwner?: boolean;
}

export const CashierView: React.FC<CashierViewProps> = ({
  products,
  ingredients = [],
  onUpdateProductStock,
  onSaveTransaction,
  settings,
  onSaveSettings,
  onOpenReceipt,
  isOffline = false,
  storeId = 'default-store',
  activeShift = null,
  onOpenFinanceTab,
  isOwner = true,
}) => {
  // Network / Offline State
  const [isDeviceOnline, setIsDeviceOnline] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  });

  React.useEffect(() => {
    const handleOnline = () => setIsDeviceOnline(true);
    const handleOffline = () => setIsDeviceOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const isOfflineMode = Boolean(isOffline || !isDeviceOnline);

  // Add-on Table Management state
  const isTableManagementUnlocked = Boolean(
    settings?.unlockedFeatures?.includes('table_management')
  );
  // Add-on Kitchen Display System (KDS) state
  const isKdsUnlocked = Boolean(
    settings?.unlockedFeatures?.includes('kitchen_display')
  );
  const [sendToKitchen, setSendToKitchen] = useState<boolean>(
    settings?.kdsAutoSendPos ?? true
  );
  const [kitchenReadyCount, setKitchenReadyCount] = useState<number>(0);

  React.useEffect(() => {
    setSendToKitchen(settings?.kdsAutoSendPos ?? true);
  }, [settings?.kdsAutoSendPos]);

  // Pantau jumlah pesanan Siap Saji (READY) dari dapur agar pelayan/kasir langsung tahu
  React.useEffect(() => {
    if (!isKdsUnlocked || isOfflineMode) {
      setKitchenReadyCount(0);
      return;
    }
    let active = true;
    const pollReady = async () => {
      try {
        const res = await fetch(
          `/api/kitchen/orders?storeId=${encodeURIComponent(storeId)}&mode=owner`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        const data = await res.json().catch(() => ({}));
        if (active && Array.isArray(data.orders)) {
          setKitchenReadyCount(
            data.orders.filter((o: any) => o.status === 'READY').length
          );
        }
      } catch {
        // ignore network hiccup
      }
    };
    void pollReady();
    const timer = setInterval(() => void pollReady(), 12000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [isKdsUnlocked, isOfflineMode, storeId]);

  const computeKitchenDeltaItems = (
    currentCart: CartItem[],
    previousCart?: CartItem[]
  ) => {
    const prevQtyMap = new Map<string, number>();
    (previousCart || []).forEach((item) => {
      prevQtyMap.set(
        item.product.id,
        (prevQtyMap.get(item.product.id) || 0) + item.quantity
      );
    });

    const deltaItems: Array<{
      productId: string;
      productName: string;
      category: string;
      quantity: number;
      note?: string;
    }> = [];

    currentCart.forEach((item) => {
      const prevQty = prevQtyMap.get(item.product.id) || 0;
      const diff = Number((item.quantity - prevQty).toFixed(2));
      if (diff > 0) {
        deltaItems.push({
          productId: item.product.id,
          productName: item.product.name,
          category: item.product.category || 'Umum',
          quantity: diff,
          note: item.note?.trim() || undefined,
        });
      }
    });

    return deltaItems;
  };

  const dispatchToKitchen = (
    itemsToSend: Array<{
      productId: string;
      productName: string;
      category: string;
      quantity: number;
      note?: string;
    }>,
    meta: {
      orderNumber?: string;
      tableName: string;
      customerName?: string;
      note?: string;
    }
  ) => {
    if (!isKdsUnlocked || !sendToKitchen || isOfflineMode || itemsToSend.length === 0) {
      return;
    }
    fetch('/api/kitchen/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeId,
        orderNumber: meta.orderNumber,
        source: 'POS',
        tableName: meta.tableName,
        customerName: meta.customerName,
        note: meta.note,
        items: itemsToSend,
      }),
    }).catch((err) => {
      console.warn('KDS dispatch skipped:', err);
    });
  };
  const [activeCashierTab, setActiveCashierTab] = useState<'catalog' | 'tables'>('catalog');
  const [isTableUpgradeModalOpen, setIsTableUpgradeModalOpen] = useState<boolean>(false);
  const [tableFilter, setTableFilter] = useState<'ALL' | 'AVAILABLE' | 'OCCUPIED' | 'BILLING'>('ALL');
  const [autoReleaseTableOnPay, setAutoReleaseTableOnPay] = useState<boolean>(true);
  const [selectedTable, setSelectedTable] = useState<StoreTable | null>(null);

  const tableStorageKey = `centpos_table_occupancy_${storeId}`;
  const qrTableListKey = `centpos_qr_tables_${storeId}`;

  const defaultTableNames = useMemo(() => {
    if (typeof window === 'undefined') return ['01', '02', '03', '04', '05', '06'];
    try {
      const saved = localStorage.getItem(qrTableListKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return ['01', '02', '03', '04', '05', '06'];
  }, [qrTableListKey]);

  const isTableLayoutUnlocked = Boolean(
    settings?.unlockedFeatures?.includes('table_layout_config')
  );

  const [tables, setTables] = useState<StoreTable[]>(() => {
    return defaultTableNames.map((num) => ({
      id: num,
      name: `Meja ${num}`,
      status: 'AVAILABLE' as TableStatus,
    }));
  });

  // Load saved tables occupancy from localStorage
  React.useEffect(() => {
    try {
      const saved = localStorage.getItem(tableStorageKey);
      if (saved) {
        const parsed: StoreTable[] = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setTables(parsed);
          return;
        }
      }
    } catch {}

    const initTables: StoreTable[] = defaultTableNames.map((num) => ({
      id: num,
      name: `Meja ${num}`,
      status: 'AVAILABLE',
    }));
    setTables(initTables);
  }, [tableStorageKey, defaultTableNames]);

  // Sinkronkan daftar meja, kapasitas, & area dari Add-On Kelola Meja (table_layout_config)
  React.useEffect(() => {
    if (!isTableLayoutUnlocked) {
      setTables((prev) => {
        const hasMetadata = prev.some(
          (t) => t.capacity !== undefined || t.area !== undefined || t.isBookable !== undefined
        );
        if (!hasMetadata) return prev;
        return prev.map((t) => ({
          ...t,
          capacity: undefined,
          area: undefined,
          isBookable: undefined,
        }));
      });
      return;
    }

    const configured =
      Array.isArray(settings.storeTables) && settings.storeTables.length > 0
        ? settings.storeTables
        : null;
    if (!configured) return;

    setTables((prev) => {
      const prevMap = new Map(prev.map((t) => [t.id.toLowerCase(), t]));
      const next: StoreTable[] = configured.map((cfg) => {
        const existing = prevMap.get(cfg.id.toLowerCase());
        if (existing) {
          return {
            ...existing,
            id: cfg.id,
            name: cfg.name,
            capacity: cfg.capacity,
            area: cfg.area,
            isBookable: cfg.isBookable,
          };
        }
        return {
          id: cfg.id,
          name: cfg.name,
          capacity: cfg.capacity,
          area: cfg.area,
          isBookable: cfg.isBookable,
          status: 'AVAILABLE' as TableStatus,
        };
      });

      // Pertahankan meja lama yang sedang terisi/billing agar transaksi aktif tidak hilang
      const cfgIds = new Set(configured.map((c) => c.id.toLowerCase()));
      prev.forEach((oldTbl) => {
        if (!cfgIds.has(oldTbl.id.toLowerCase()) && oldTbl.status !== 'AVAILABLE') {
          next.push(oldTbl);
        }
      });

      try {
        localStorage.setItem(tableStorageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, [isTableLayoutUnlocked, settings.storeTables, tableStorageKey]);

  const saveTablesLocally = React.useCallback(
    (nextTables: StoreTable[]) => {
      setTables(nextTables);
      try {
        localStorage.setItem(tableStorageKey, JSON.stringify(nextTables));
      } catch (e) {
        console.warn('Could not save tables locally:', e);
      }
    },
    [tableStorageKey]
  );

  // Sinkronisasi otomatis pesanan Self-Order (QR Meja /order & QR Takeaway) ke Kasir
  interface ActiveQrTakeawayOrder {
    id: string;
    orderNumber: string;
    customerName: string;
    note?: string;
    cartItems: CartItem[];
    totalAmount: number;
    createdAt: string;
  }
  const [qrTakeawayOrders, setQrTakeawayOrders] = useState<ActiveQrTakeawayOrder[]>([]);
  const [activeQrTakeawayOrder, setActiveQrTakeawayOrder] = useState<ActiveQrTakeawayOrder | null>(null);
  interface HeldOrder {
    id: string;
    label: string;
    customerName: string;
    cartItems: CartItem[];
    discountPercent: number;
    selectedTier: CustomerTier;
    totalAmount: number;
    savedAt: string;
  }
  const heldOrdersStorageKey = `centpos_held_orders_${storeId || 'default-store'}`;
  const [heldOrders, setHeldOrders] = useState<HeldOrder[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const saved = localStorage.getItem(`centpos_held_orders_${storeId || 'default-store'}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage read error
    }
    return [];
  });
  const [activeHoldOrderId, setActiveHoldOrderId] = useState<string | null>(null);
  const [holdSearchQuery, setHoldSearchQuery] = useState<string>('');
  const saveHeldOrdersLocally = (next: HeldOrder[]) => {
    setHeldOrders(next);
    try {
      localStorage.setItem(heldOrdersStorageKey, JSON.stringify(next));
    } catch {
      // ignore storage write error
    }
  };

  React.useEffect(() => {
    if (isTableManagementUnlocked || !storeId) return;
    let isMounted = true;

    const fetchHeldOrders = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      try {
        const res = await fetch(`/api/order/held?storeId=${encodeURIComponent(storeId)}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const json = await res.json();
        if (isMounted && Array.isArray(json.orders)) {
          saveHeldOrdersLocally(json.orders);
        }
      } catch {
        // ignore network polling error
      }
    };

    void fetchHeldOrders();
    const timer = setInterval(fetchHeldOrders, 10000);
    return () => {
      isMounted = false;
      clearInterval(timer);
    };
  }, [storeId, isTableManagementUnlocked]);
  const [activeDeliveryCount, setActiveDeliveryCount] = useState<number>(0);
  const recentlyClearedTakeawayIdsRef = useRef<Map<string, number>>(new Map());
  const recentlyClearedTableKeysRef = useRef<Map<string, number>>(new Map());
  const productsRef = useRef<Product[]>(products);
  React.useEffect(() => {
    productsRef.current = products;
  }, [products]);

  const isHomeDeliveryUnlocked = Boolean(
    settings?.unlockedFeatures?.includes('home_delivery')
  );

  const isAnyQrAddonActive = Boolean(
    isTableManagementUnlocked ||
      isHomeDeliveryUnlocked ||
      settings?.unlockedFeatures?.includes('qr_self_order') ||
      settings?.unlockedFeatures?.includes('qr_table_order')
  );

  const normalizeTableKey = React.useCallback((raw: string): string => {
    return raw
      .trim()
      .replace(/^meja\s*/i, '')
      .replace(/^0+(?=\d)/, '')
      .toLowerCase();
  }, []);

  const syncActiveQrOrders = React.useCallback(async () => {
    if (!isAnyQrAddonActive || isOfflineMode) return;
    try {
      const res = await fetch(
        `/api/order/table-active?storeId=${encodeURIComponent(storeId)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      const rawOrders: Array<{
        id: string;
        orderNumber: string;
        tableNumber: string;
        isTakeaway?: boolean;
        customerName: string;
        note: string;
        items: Array<{
          productId: string;
          productName: string;
          category?: string;
          quantity: number;
          sellPrice: number;
          subtotal: number;
        }>;
        totalAmount: number;
        paymentMethod: string;
        paymentStatus: string;
        createdAt: string;
      }> = Array.isArray(data.orders) ? data.orders : [];

      const rawTakeawayOrders: typeof rawOrders = Array.isArray(data.takeawayOrders)
        ? data.takeawayOrders
        : [];

      // Pastikan pesanan TAKEAWAY tidak pernah masuk ke Denah Meja
      const activeOrders = rawOrders.filter(
        (o) => !o.isTakeaway && String(o.tableNumber || '').trim().toUpperCase() !== 'TAKEAWAY'
      );

      const now = Date.now();
      // Bersihkan entry grace period yang sudah > 10 detik
      recentlyClearedTableKeysRef.current.forEach((ts, k) => {
        if (now - ts > 10000) {
          recentlyClearedTableKeysRef.current.delete(k);
        }
      });
      recentlyClearedTakeawayIdsRef.current.forEach((ts, k) => {
        if (now - ts > 10000) {
          recentlyClearedTakeawayIdsRef.current.delete(k);
        }
      });

      // Kelompokkan pesanan aktif per nomor meja ternormalisasi
      const grouped = new Map<string, typeof activeOrders>();
      activeOrders.forEach((ord) => {
        const key = normalizeTableKey(ord.tableNumber || '');
        if (!key || key === 'takeaway') return;
        const list = grouped.get(key) || [];
        list.push(ord);
        grouped.set(key, list);
      });

      const buildCartItemsFromQr = (ordersList: typeof activeOrders): CartItem[] => {
        const mergedMap = new Map<string, CartItem>();
        const currentProducts = productsRef.current;

        ordersList.forEach((ord) => {
          (ord.items || []).forEach((it) => {
            const matchedProduct = currentProducts.find((p) => p.id === it.productId);
            const prodObj: Product = matchedProduct || {
              id: it.productId || `qr-${it.productName}`,
              name: it.productName || 'Menu QR',
              category: it.category || 'Umum',
              barcode: '',
              buyPrice: 0,
              sellPrice: Number(it.sellPrice || 0),
              stock: 999,
              unit: 'pcs',
            };
            const existing = mergedMap.get(prodObj.id);
            if (existing) {
              existing.quantity = Number((existing.quantity + Number(it.quantity || 1)).toFixed(2));
            } else {
              mergedMap.set(prodObj.id, {
                product: prodObj,
                quantity: Number(it.quantity || 1),
                selectedPrice: Number(it.sellPrice || prodObj.sellPrice || 0),
                priceTier: 'customer',
              });
            }
          });
        });

        return Array.from(mergedMap.values());
      };

      // Update antrean QR Takeaway (Bayar di Kasir) secara terpisah dari Denah Meja
      const nextTakeaways: ActiveQrTakeawayOrder[] = rawTakeawayOrders
        .filter((o) => !recentlyClearedTakeawayIdsRef.current.has(o.id))
        .map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          customerName: o.customerName || 'Pelanggan Takeaway',
          note: o.note || undefined,
          cartItems: buildCartItemsFromQr([o]),
          totalAmount: Number(o.totalAmount || 0),
          createdAt: o.createdAt,
        }));
      setQrTakeawayOrders(nextTakeaways);
      setActiveDeliveryCount(Number(data.activeDeliveryCount || 0));

      if (!isTableManagementUnlocked) return;

      setTables((prevTables) => {
        let changed = false;
        const matchedKeys = new Set<string>();

        const nextTables = prevTables.map((tbl) => {
          const key = normalizeTableKey(tbl.id || tbl.name);
          matchedKeys.add(key);

          // Jika meja ini baru saja dikosongkan kasir, tunda overwrite sementara menunggu PATCH selesai
          if (recentlyClearedTableKeysRef.current.has(key)) {
            return tbl;
          }

          const tableOrders = grouped.get(key);
          if (!tableOrders || tableOrders.length === 0) {
            // Jika sebelumnya meja terisi karena QR dan kini sudah kosong di server, reset otomatis
            if (tbl.qrOrderIds && tbl.qrOrderIds.length > 0) {
              changed = true;
              return {
                ...tbl,
                status: 'AVAILABLE' as TableStatus,
                customerName: '',
                cartItems: [],
                totalAmount: 0,
                duration: '',
                qrOrderIds: undefined,
                qrOrderNumbers: undefined,
                qrPaymentStatus: undefined,
                qrPaidAmount: undefined,
                qrNote: undefined,
                updatedAt: new Date().toISOString(),
              };
            }
            return tbl;
          }

          const unpaidOrders = tableOrders.filter(
            (o) => o.paymentMethod === 'cashier' && o.paymentStatus !== 'paid'
          );
          const paidOnlineOrders = tableOrders.filter(
            (o) => o.paymentMethod === 'online' && o.paymentStatus === 'paid'
          );

          const isUnpaid = unpaidOrders.length > 0;
          const targetOrders = isUnpaid ? unpaidOrders : paidOnlineOrders;
          if (targetOrders.length === 0) return tbl;

          const nextIds = targetOrders.map((o) => o.id);
          const nextNumbers = targetOrders.map((o) => o.orderNumber);
          const nextPayStatus: 'unpaid' | 'paid_online' = isUnpaid ? 'unpaid' : 'paid_online';
          const nextTotal = targetOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
          const latestCustomer =
            targetOrders[targetOrders.length - 1]?.customerName || tbl.customerName || tbl.name;
          const combinedNotes = targetOrders
            .map((o) => o.note)
            .filter(Boolean)
            .join(' • ');

          const prevIdsSig = (tbl.qrOrderIds || []).join(',');
          const nextIdsSig = nextIds.join(',');

          if (
            prevIdsSig === nextIdsSig &&
            tbl.qrPaymentStatus === nextPayStatus &&
            tbl.status === 'OCCUPIED' &&
            Number(tbl.totalAmount || 0) === nextTotal
          ) {
            return tbl;
          }

          changed = true;
          const qrCartItems = buildCartItemsFromQr(targetOrders);

          return {
            ...tbl,
            status: 'OCCUPIED' as TableStatus,
            customerName: latestCustomer,
            cartItems: qrCartItems,
            totalAmount: nextTotal,
            duration: 'Self-Order QR',
            qrOrderIds: nextIds,
            qrOrderNumbers: nextNumbers,
            qrPaymentStatus: nextPayStatus,
            qrPaidAmount: isUnpaid ? undefined : nextTotal,
            qrNote: combinedNotes || undefined,
            updatedAt: new Date().toISOString(),
          };
        });

        // Jika ada pesanan QR untuk nomor meja yang belum ada di daftar lokal, tambahkan otomatis
        grouped.forEach((tableOrders, key) => {
          if (matchedKeys.has(key) || recentlyClearedTableKeysRef.current.has(key)) return;
          const unpaidOrders = tableOrders.filter(
            (o) => o.paymentMethod === 'cashier' && o.paymentStatus !== 'paid'
          );
          const paidOnlineOrders = tableOrders.filter(
            (o) => o.paymentMethod === 'online' && o.paymentStatus === 'paid'
          );
          const isUnpaid = unpaidOrders.length > 0;
          const targetOrders = isUnpaid ? unpaidOrders : paidOnlineOrders;
          if (targetOrders.length === 0) return;

          const rawNum = targetOrders[0].tableNumber.trim();
          const nextTotal = targetOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
          changed = true;
          nextTables.push({
            id: rawNum,
            name: /^meja\s/i.test(rawNum) ? rawNum : `Meja ${rawNum}`,
            capacity: 4,
            status: 'OCCUPIED',
            customerName: targetOrders[targetOrders.length - 1]?.customerName || `Meja ${rawNum}`,
            cartItems: buildCartItemsFromQr(targetOrders),
            totalAmount: nextTotal,
            duration: 'Self-Order QR',
            qrOrderIds: targetOrders.map((o) => o.id),
            qrOrderNumbers: targetOrders.map((o) => o.orderNumber),
            qrPaymentStatus: isUnpaid ? 'unpaid' : 'paid_online',
            qrPaidAmount: isUnpaid ? undefined : nextTotal,
            qrNote: targetOrders.map((o) => o.note).filter(Boolean).join(' • ') || undefined,
            updatedAt: new Date().toISOString(),
          });
        });

        if (changed) {
          try {
            localStorage.setItem(tableStorageKey, JSON.stringify(nextTables));
          } catch {}
          return nextTables;
        }
        return prevTables;
      });
    } catch {
      // Abaikan error jaringan sementara; polling berikutnya akan mencoba lagi
    }
  }, [isAnyQrAddonActive, isTableManagementUnlocked, isOfflineMode, storeId, normalizeTableKey, tableStorageKey]);

  React.useEffect(() => {
    if (!isAnyQrAddonActive || isOfflineMode) return;
    void syncActiveQrOrders();
    const timer = setInterval(() => {
      void syncActiveQrOrders();
    }, 6000);
    return () => clearInterval(timer);
  }, [isAnyQrAddonActive, isOfflineMode, syncActiveQrOrders]);

  // Sinkronisasi Reservasi Meja Hari Ini ke Denah Meja Kasir (jika Add-On table_reservation aktif)
  const isReservationUnlocked = Boolean(
    settings?.unlockedFeatures?.includes('table_reservation')
  );
  const [todayReservations, setTodayReservations] = useState<TableReservation[]>([]);
  const [checkingInReservationId, setCheckingInReservationId] = useState<string | null>(null);

  const syncTodayReservations = React.useCallback(async () => {
    if (!isReservationUnlocked || isOfflineMode) return;
    try {
      const now = new Date();
      const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
        now.getDate()
      ).padStart(2, '0')}`;
      const res = await fetch(
        `/api/reservations?storeId=${encodeURIComponent(storeId)}&date=${encodeURIComponent(todayStr)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      const rows: TableReservation[] = Array.isArray(data.reservations)
        ? data.reservations.filter((r: TableReservation) =>
            ['PENDING', 'CONFIRMED', 'SEATED'].includes(r.status)
          )
        : [];
      setTodayReservations(rows);

      if (!isTableManagementUnlocked) return;

      const byTableKey = new Map<string, TableReservation[]>();
      rows.forEach((r) => {
        const key = normalizeTableKey(r.tableId || r.tableName);
        if (!key) return;
        const list = byTableKey.get(key) || [];
        list.push(r);
        byTableKey.set(key, list);
      });

      const buildPreOrderCart = (rsv: TableReservation): CartItem[] => {
        const currentProducts = productsRef.current;
        return (rsv.preOrderItems || []).map((it) => {
          const matchedProduct = currentProducts.find((p) => p.id === it.productId);
          const prodObj: Product = matchedProduct || {
            id: it.productId || `rsv-${it.productName}`,
            name: it.productName || 'Menu Pre-Order',
            category: it.category || 'Umum',
            barcode: '',
            buyPrice: 0,
            sellPrice: Number(it.sellPrice || 0),
            stock: 999,
            unit: 'pcs',
          };
          return {
            product: prodObj,
            quantity: Number(it.quantity || 1),
            selectedPrice: Number(it.sellPrice || prodObj.sellPrice || 0),
            priceTier: 'customer',
          };
        });
      };

      setTables((prevTables) => {
        let changed = false;
        const nextTables = prevTables.map((tbl) => {
          const key = normalizeTableKey(tbl.id || tbl.name);
          if (recentlyClearedTableKeysRef.current.has(key)) return tbl;

          const tableRsvs = byTableKey.get(key) || [];
          const seatedRsv = tableRsvs.find((r) => r.status === 'SEATED');
          const upcomingRsv = tableRsvs.find(
            (r) => r.status === 'CONFIRMED' || r.status === 'PENDING'
          );

          if (seatedRsv) {
            const paidDp =
              seatedRsv.depositPaymentStatus === 'paid' ? Number(seatedRsv.depositAmount || 0) : 0;
            if (
              tbl.reservationId === seatedRsv.id &&
              tbl.status === 'OCCUPIED' &&
              Number(tbl.reservationDepositPaid || 0) === paidDp
            ) {
              return tbl;
            }
            changed = true;
            const preOrderCart =
              tbl.cartItems && tbl.cartItems.length > 0
                ? tbl.cartItems
                : buildPreOrderCart(seatedRsv);
            const nextTotal =
              preOrderCart.reduce(
                (s, it) => s + (it.selectedPrice ?? it.product.sellPrice) * it.quantity,
                0
              ) || Number(seatedRsv.preOrderTotal || 0);
            return {
              ...tbl,
              status: 'OCCUPIED' as TableStatus,
              customerName: seatedRsv.customerName,
              cartItems: preOrderCart,
              totalAmount: nextTotal,
              duration: `Reservasi ${seatedRsv.reservationTime}`,
              reservationId: seatedRsv.id,
              reservationCode: seatedRsv.bookingCode,
              reservationTime: seatedRsv.reservationTime,
              reservationPax: seatedRsv.partySize,
              reservationDepositPaid: paidDp,
              reservationPreOrderFullyPaid: Boolean(
                seatedRsv.isPreOrderFullyPaid && seatedRsv.depositPaymentStatus === 'paid'
              ),
              updatedAt: new Date().toISOString(),
            };
          }

          if (upcomingRsv && tbl.status === 'AVAILABLE') {
            const paidDp =
              upcomingRsv.depositPaymentStatus === 'paid'
                ? Number(upcomingRsv.depositAmount || 0)
                : 0;
            if (
              tbl.reservationId === upcomingRsv.id &&
              tbl.reservationTime === upcomingRsv.reservationTime &&
              Number(tbl.reservationDepositPaid || 0) === paidDp
            ) {
              return tbl;
            }
            changed = true;
            return {
              ...tbl,
              customerName: upcomingRsv.customerName,
              reservationId: upcomingRsv.id,
              reservationCode: upcomingRsv.bookingCode,
              reservationTime: upcomingRsv.reservationTime,
              reservationPax: upcomingRsv.partySize,
              reservationDepositPaid: paidDp,
              reservationPreOrderFullyPaid: Boolean(
                upcomingRsv.isPreOrderFullyPaid && upcomingRsv.depositPaymentStatus === 'paid'
              ),
            };
          }

          // Bersihkan metadata reservasi jika sudah tidak aktif lagi di server
          if (tbl.reservationId && !seatedRsv && !upcomingRsv) {
            changed = true;
            return {
              ...tbl,
              ...(tbl.status === 'AVAILABLE' ? { customerName: '' } : {}),
              reservationId: undefined,
              reservationCode: undefined,
              reservationTime: undefined,
              reservationPax: undefined,
              reservationDepositPaid: undefined,
              reservationPreOrderFullyPaid: undefined,
            };
          }

          return tbl;
        });

        if (changed) {
          try {
            localStorage.setItem(tableStorageKey, JSON.stringify(nextTables));
          } catch {}
          return nextTables;
        }
        return prevTables;
      });
    } catch {
      // Abaikan error sementara
    }
  }, [
    isReservationUnlocked,
    isTableManagementUnlocked,
    isOfflineMode,
    storeId,
    normalizeTableKey,
    tableStorageKey,
  ]);

  React.useEffect(() => {
    if (!isReservationUnlocked || isOfflineMode) return;
    void syncTodayReservations();
    const timer = setInterval(() => {
      void syncTodayReservations();
    }, 10000);
    return () => clearInterval(timer);
  }, [isReservationUnlocked, isOfflineMode, syncTodayReservations]);

  const handleQuickCheckInReservation = async (rsvId: string, tableName: string) => {
    if (isOfflineMode) return;
    setCheckingInReservationId(rsvId);
    try {
      const res = await fetch('/api/reservations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reservationId: rsvId,
          storeId,
          status: 'SEATED',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await syncTodayReservations();
        void showAlert({
          title: `Check-In ${tableName} Berhasil`,
          message: data.dispatchedToKds
            ? 'Tamu telah Check-In, meja ditandai Terisi, dan menu Pre-Order otomatis dikirim ke Layar Dapur (KDS)!'
            : 'Tamu telah Check-In dan meja kini ditandai Terisi.',
          variant: 'success',
        });
      }
    } catch {
      // ignore
    } finally {
      setCheckingInReservationId(null);
    }
  };

  // State
  const [selectedCategory, setSelectedCategory] = useState<Category>('Semua');
  const [selectedTier, setSelectedTier] = useState<CustomerTier>('customer');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState<string>('Pelanggan Umum');
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState<boolean>(false);
  const [isMobileCartOpen, setIsMobileCartOpen] = useState<boolean>(false);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState<boolean>(false);

  // Add-On Promosi, Voucher & Event (promo_campaigns) — tetap jalan saat offline via cache localStorage
  const isPromoUnlocked = Boolean(settings?.unlockedFeatures?.includes('promo_campaigns'));
  const promoCacheKey = `centpos_promotions_${storeId}`;
  const [storePromotions, setStorePromotions] = useState<StorePromotion[]>([]);
  const [appliedVoucherCode, setAppliedVoucherCode] = useState<string>('');

  React.useEffect(() => {
    if (!isPromoUnlocked) {
      setStorePromotions([]);
      setAppliedVoucherCode('');
      return;
    }
    try {
      const cached = localStorage.getItem(promoCacheKey);
      if (cached) {
        const parsed: StorePromotion[] = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          setStorePromotions(parsed.filter((p) => isPromoActiveToday(p)));
        }
      }
    } catch {}

    if (isOfflineMode) return;
    let active = true;
    fetch(`/api/promotions?storeId=${encodeURIComponent(storeId)}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data || !Array.isArray(data.promotions)) return;
        try {
          localStorage.setItem(promoCacheKey, JSON.stringify(data.promotions));
        } catch {}
        setStorePromotions(data.promotions.filter((p: StorePromotion) => isPromoActiveToday(p)));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isPromoUnlocked, isOfflineMode, storeId, promoCacheKey]);

  // Helper untuk mendapatkan harga jual berdasarkan tier harga (Customer, Agen, Member)
  const getProductPriceForTier = (product: Product, tier: CustomerTier = selectedTier) => {
    if (tier === 'agen' && product.agentPrice && product.agentPrice > 0) {
      return product.agentPrice;
    }
    if (tier === 'member' && product.memberPrice && product.memberPrice > 0) {
      return product.memberPrice;
    }
    return product.sellPrice;
  };

  const handleTierChange = (newTier: CustomerTier) => {
    // Kunci harga Agen & Member jika modul multi-tier belum dibeli/diaktifkan
    if (newTier !== 'customer' && !settings.enableMultiTierPricing) {
      if (isOwner) setIsUpgradeModalOpen(true);
      return;
    }

    setSelectedTier(newTier);
    setCart((prevCart) =>
      prevCart.map((item) => ({
        ...item,
        priceTier: newTier,
        selectedPrice: getProductPriceForTier(item.product, newTier),
      }))
    );
  };

  // Checkout State
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('TUNAI');
  const [amountPaid, setAmountPaid] = useState<number>(0);

  // Jika dalam mode offline, paksa metode pembayaran hanya TUNAI
  React.useEffect(() => {
    if (isOfflineMode && paymentMethod !== 'TUNAI') {
      setPaymentMethod('TUNAI');
    }
  }, [isOfflineMode, paymentMethod]);

  const barcodeInputRef = useRef<HTMLInputElement>(null);

  const customCategories = settings?.customCategories;

  const categories: Category[] = useMemo(() => {
    const used = new Set(products.map((p) => p.category).filter(Boolean));
    const ordered = Array.from(
      new Set([
        'Makanan',
        'Minuman',
        'Snack',
        'Sembako',
        'Lainnya',
        ...(customCategories || []),
        ...Array.from(used),
      ])
    ).filter((cat) => used.has(cat));
    return ['Semua', ...ordered];
  }, [products, customCategories]);

  React.useEffect(() => {
    if (selectedCategory !== 'Semua' && !categories.includes(selectedCategory)) {
      setSelectedCategory('Semua');
    }
  }, [categories, selectedCategory]);

  // Filtered products
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchCategory = selectedCategory === 'Semua' || p.category === selectedCategory;
      const matchSearch =
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.barcode.includes(searchQuery);
      return matchCategory && matchSearch;
    });
  }, [products, selectedCategory, searchQuery]);

  const getAvailableStock = (product: Product): number => {
    if (
      product.itemType === 'recipe' &&
      product.recipe &&
      product.recipe.length > 0 &&
      ingredients.length > 0
    ) {
      const capacities = product.recipe.map((r) => {
        const ing = ingredients.find((i) => i.id === r.ingredientId);
        if (!ing || r.amount <= 0) return 0;
        return Math.floor((ing.stock / r.amount) * 100) / 100;
      });
      return Math.min(...capacities);
    }
    return product.stock;
  };

  // Cart operations
  const addToCart = (product: Product) => {
    const avail = getAvailableStock(product);
    if (avail <= 0) return;
    const tierPrice = getProductPriceForTier(product, selectedTier);

    setCart((prevCart) => {
      const existing = prevCart.find((item) => item.product.id === product.id);
      if (existing) {
        if (existing.quantity >= avail) return prevCart; // limit to stock
        return prevCart.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: Number((item.quantity + 1).toFixed(2)) }
            : item
        );
      }
      return [...prevCart, { product, quantity: 1, selectedPrice: tierPrice, priceTier: selectedTier }];
    });
  };

  const updateQuantity = (productId: string, delta: number) => {
    setCart((prevCart) => {
      return prevCart
        .map((item) => {
          if (item.product.id === productId) {
            const avail = getAvailableStock(item.product);
            const newQty = Number((item.quantity + delta).toFixed(2));
            if (newQty <= 0) return null;
            if (newQty > avail) return item;
            return { ...item, quantity: newQty };
          }
          return item;
        })
        .filter(Boolean) as CartItem[];
    });
  };

  const setExactQuantity = (productId: string, qty: number) => {
    if (isNaN(qty) || qty <= 0) {
      removeFromCart(productId);
      return;
    }
    setCart((prevCart) =>
      prevCart.map((item) => {
        if (item.product.id === productId) {
          const avail = getAvailableStock(item.product);
          const clamped = Math.min(avail, Number(qty.toFixed(2)));
          return { ...item, quantity: clamped };
        }
        return item;
      })
    );
  };

  const [editingNoteProductId, setEditingNoteProductId] = useState<string | null>(null);

  const updateCartItemNote = (productId: string, note: string) => {
    setCart((prevCart) =>
      prevCart.map((item) =>
        item.product.id === productId ? { ...item, note } : item
      )
    );
  };

  const removeFromCart = (productId: string) => {
    setCart((prevCart) => prevCart.filter((item) => item.product.id !== productId));
    if (editingNoteProductId === productId) {
      setEditingNoteProductId(null);
    }
  };

  const clearCart = () => {
    setCart([]);
    setDiscountPercent(0);
    setActiveQrTakeawayOrder(null);
    setActiveHoldOrderId(null);
    setEditingNoteProductId(null);
  };

  // Barcode quick scan
  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    const matched = products.find(
      (p) => p.barcode.toLowerCase() === searchQuery.trim().toLowerCase()
    );
    if (matched && getAvailableStock(matched) > 0) {
      addToCart(matched);
      setSearchQuery('');
    }
  };

  // Calculations
  const subtotal = useMemo(() => {
    return cart.reduce((acc, item) => {
      const itemPrice = item.selectedPrice ?? getProductPriceForTier(item.product, item.priceTier || selectedTier);
      return acc + itemPrice * item.quantity;
    }, 0);
  }, [cart, selectedTier]);

  const manualDiscountAmount = useMemo(() => {
    return Math.round((subtotal * discountPercent) / 100);
  }, [subtotal, discountPercent]);

  const promoCalc = useMemo(() => {
    if (!isPromoUnlocked || storePromotions.length === 0 || cart.length === 0) {
      return calculateCartPromotions([], [], '');
    }
    return calculateCartPromotions(
      storePromotions,
      cart.map((item) => ({
        productId: item.product.id,
        category: item.product.category,
        unitPrice:
          item.selectedPrice ?? getProductPriceForTier(item.product, item.priceTier || selectedTier),
        quantity: item.quantity,
      })),
      appliedVoucherCode
    );
  }, [isPromoUnlocked, storePromotions, cart, selectedTier, appliedVoucherCode]);

  const promoDiscountAmount = promoCalc.totalPromoDiscount;

  const discountAmount = Math.min(subtotal, manualDiscountAmount + promoDiscountAmount);

  const taxableAmount = Math.max(0, subtotal - discountAmount);

  const taxAmount = useMemo(() => {
    return settings.enableTax ? (taxableAmount * settings.taxPercent) / 100 : 0;
  }, [taxableAmount, settings.enableTax, settings.taxPercent]);

  const totalBeforeDeposit = Math.round(taxableAmount + taxAmount);

  const reservationDepositDeduction = useMemo(() => {
    if (!selectedTable?.reservationDepositPaid || selectedTable.reservationDepositPaid <= 0) {
      return 0;
    }
    return Math.min(totalBeforeDeposit, Math.round(selectedTable.reservationDepositPaid));
  }, [selectedTable, totalBeforeDeposit]);

  const totalAmount = Math.max(0, totalBeforeDeposit - reservationDepositDeduction);

  const changeAmount = Math.max(0, amountPaid - totalAmount);

  // Quick cash buttons based on total
  const quickCashOptions = useMemo(() => {
    if (totalAmount <= 0) return [];
    const baseOptions = [10000, 20000, 50000, 100000, 200000, 500000];
    const higherOptions = baseOptions.filter((opt) => opt >= totalAmount);
    return Array.from(new Set([totalAmount, ...higherOptions])).slice(0, 5);
  }, [totalAmount]);

  const handleOpenCheckout = () => {
    if (cart.length === 0) return;
    setAmountPaid(totalAmount);
    setPaymentMethod('TUNAI');
    setIsCheckoutModalOpen(true);
  };

  const { showAlert, showConfirm } = useDialog();

  const handleLoadQrTakeawayOrder = async (ord: ActiveQrTakeawayOrder) => {
    if (cart.length > 0) {
      const ok = await showConfirm({
        title: 'Muat Pesanan Takeaway QR?',
        message: `Keranjang saat ini tidak kosong. Muat pesanan Takeaway atas nama "${ord.customerName}" (${formatCurrency(
          ord.totalAmount
        )}) dan ganti isi keranjang sekarang?`,
        confirmText: 'Muat & Tagih',
        cancelText: 'Batal',
        variant: 'primary',
      });
      if (!ok) return;
    }
    setSelectedTable(null);
    setActiveQrTakeawayOrder(ord);
    setCart(ord.cartItems);
    setCustomerName(`Takeaway - ${ord.customerName}`);
    setActiveCashierTab('catalog');
  };

  const handleSelectTable = async (table: StoreTable) => {
    if (!isTableManagementUnlocked) {
      if (isOwner) setIsTableUpgradeModalOpen(true);
      return;
    }
    setActiveQrTakeawayOrder(null);

    // Jika meja berasal dari Self-Order yang SUDAH LUNAS ONLINE: jangan ditagih ulang di keranjang!
    if (table.qrPaymentStatus === 'paid_online') {
      const itemsSummary = (table.cartItems || [])
        .map((it) => `${it.quantity}× ${it.product.name}`)
        .join(', ');
      const ok = await showConfirm({
        title: `${table.name} — ✓ Sudah Lunas Online`,
        message: `Pesanan Self-Order (${itemsSummary || 'Menu QR'}) senilai ${formatCurrency(
          table.qrPaidAmount || table.totalAmount || 0
        )} SUDAH LUNAS via pembayaran online.\n\nTamu tidak perlu ditagih lagi. Klik "Tambah Pesanan Baru" hanya jika tamu ingin memesan menu tambahan di kasir, atau klik "Kosongkan" di kartu meja setelah tamu pulang.`,
        confirmText: 'Tambah Pesanan Baru',
        cancelText: 'Tutup',
        variant: 'primary',
      });
      if (!ok) return;

      setCart([]);
      setCustomerName(table.customerName || table.name);
      setSelectedTable(table);
      setActiveCashierTab('catalog');
      return;
    }

    if (table.cartItems && table.cartItems.length > 0) {
      if (cart.length > 0) {
        const ok = await showConfirm({
          title: 'Ganti Pesanan Meja?',
          message: `Meja ${table.name} memiliki pesanan tersimpan sebelumnya. Ingin memuat pesanan meja ini dan mengganti isi keranjang saat ini?`,
          confirmText: 'Muat Pesanan Meja',
          cancelText: 'Batal',
          variant: 'primary',
        });
        if (!ok) return;
      }
      setCart(table.cartItems);
      setCustomerName(table.customerName || table.name);
    } else {
      if (!customerName || customerName === 'Pelanggan Umum') {
        setCustomerName(table.name);
      }
    }

    setSelectedTable(table);
    setActiveCashierTab('catalog');
  };

  const handleLoadHeldOrder = (ord: HeldOrder) => {
    setSelectedTable(null);
    setActiveQrTakeawayOrder(null);
    setActiveHoldOrderId(ord.id);
    setCart(ord.cartItems);
    setCustomerName(ord.customerName || ord.label);
    setDiscountPercent(ord.discountPercent || 0);
    setSelectedTier(ord.selectedTier || 'customer');
    setActiveCashierTab('catalog');
  };

  const handleDeleteHeldOrder = (id: string) => {
    saveHeldOrdersLocally(heldOrders.filter((o) => o.id !== id));
    if (activeHoldOrderId === id) {
      setActiveHoldOrderId(null);
    }
    if (storeId && !id.startsWith('hold-')) {
      fetch(`/api/order/held?storeId=${encodeURIComponent(storeId)}&id=${encodeURIComponent(id)}&action=cancel`, {
        method: 'DELETE',
      }).catch(() => {});
    }
  };

  const handleHoldTableOrder = () => {
    if (cart.length === 0) {
      void showAlert({
        title: 'Keranjang Kosong',
        message: 'Pilih minimal 1 produk di menu untuk menyimpan pesanan.',
        variant: 'warning',
      });
      return;
    }

    // Mode Hold Tanpa Meja hanya aktif jika Modul Manajemen Meja belum diaktifkan
    if (!selectedTable) {
      if (isTableManagementUnlocked) {
        void showAlert({
          title: 'Pilih Meja Terlebih Dahulu',
          message: 'Silakan pilih nomor meja sebelum menyimpan pesanan.',
          variant: 'info',
        });
        setActiveCashierTab('tables');
        return;
      }
      const cleanName = customerName.trim();
      const nowTime = new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const existingHold = activeHoldOrderId
        ? heldOrders.find((o) => o.id === activeHoldOrderId)
        : undefined;

      const label =
        cleanName && cleanName !== 'Pelanggan Umum'
          ? cleanName
          : existingHold?.label || `Hold #${heldOrders.length + 1} (Takeaway)`;

      const nextHold: HeldOrder = {
        id: existingHold ? existingHold.id : `hold-${Date.now()}`,
        label,
        customerName: cleanName || label,
        cartItems: cart,
        discountPercent,
        selectedTier,
        totalAmount,
        savedAt: nowTime,
      };

      const nextHeldOrders = existingHold
        ? heldOrders.map((o) => (o.id === existingHold.id ? nextHold : o))
        : [nextHold, ...heldOrders];

      const kitchenDelta = computeKitchenDeltaItems(cart, existingHold?.cartItems);
      if (kitchenDelta.length > 0) {
        dispatchToKitchen(kitchenDelta, {
          tableName: 'Takeaway (Hold)',
          customerName: label,
          note: existingHold ? 'Tambahan pesanan Hold (Takeaway)' : 'Pesanan Hold (Takeaway)',
        });
      }

      saveHeldOrdersLocally(nextHeldOrders);
      if (storeId) {
        const localTempId = nextHold.id;
        fetch('/api/order/held', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            storeId,
            id: existingHold ? existingHold.id : undefined,
            label: nextHold.label,
            customerName: nextHold.customerName,
            cartItems: nextHold.cartItems,
            discountPercent: nextHold.discountPercent,
            selectedTier: nextHold.selectedTier,
            totalAmount: nextHold.totalAmount,
            savedAt: nextHold.savedAt,
          }),
        })
          .then((res) => (res.ok ? res.json() : null))
          .then((json) => {
            if (json?.id && json.id !== localTempId) {
              setHeldOrders((prev) => {
                const synced = prev.map((o) => (o.id === localTempId ? { ...o, id: json.id } : o));
                try {
                  localStorage.setItem(heldOrdersStorageKey, JSON.stringify(synced));
                } catch {
                  // ignore
                }
                return synced;
              });
            }
          })
          .catch(() => {});
      }
      setCart([]);
      setCustomerName('Pelanggan Umum');
      setDiscountPercent(0);
      setActiveHoldOrderId(null);
      setIsMobileCartOpen(false);

      void showAlert({
        title: existingHold ? 'Pesanan Hold Diperbarui' : 'Pesanan Disimpan (Tanpa Meja)',
        message: `Pesanan "${label}" berhasil disimpan di daftar Pesanan Tersimpan.${
          isKdsUnlocked && sendToKitchen && kitchenDelta.length > 0
            ? ' Tiket pesanan juga telah dikirim ke Layar Dapur (KDS).'
            : ''
        }`,
        variant: 'success',
      });
      return;
    }

    if (!isTableManagementUnlocked) {
      if (isOwner) setIsTableUpgradeModalOpen(true);
      return;
    }

    const prevTableObj = tables.find((t) => t.id === selectedTable.id);
    const kitchenDelta = computeKitchenDeltaItems(cart, prevTableObj?.cartItems);

    const updatedTables = tables.map((t) => {
      if (t.id === selectedTable.id) {
        return {
          ...t,
          status: 'OCCUPIED' as TableStatus,
          customerName: customerName || t.customerName || selectedTable.name,
          cartItems: cart,
          totalAmount: totalAmount,
          duration: 'Baru saja',
          updatedAt: new Date().toISOString(),
        };
      }
      return t;
    });

    saveTablesLocally(updatedTables);
    setSelectedTable((prev) => (prev ? { ...prev, status: 'OCCUPIED', cartItems: cart } : null));

    if (kitchenDelta.length > 0) {
      dispatchToKitchen(kitchenDelta, {
        tableName: selectedTable.name,
        customerName: customerName || selectedTable.name,
        note: prevTableObj?.cartItems?.length ? 'Tambahan pesanan meja (Open Bill)' : 'Pesanan Open Bill',
      });
    }

    void showAlert({
      title: 'Pesanan Meja Disimpan',
      message: `Pesanan ${selectedTable.name} berhasil disimpan!${
        isKdsUnlocked && isOfflineMode
          ? ' KDS sedang offline — harap infokan pesanan ke dapur secara manual.'
          : isKdsUnlocked && sendToKitchen && kitchenDelta.length > 0
          ? ' Tiket pesanan juga telah dikirim ke Layar Dapur (KDS).'
          : ' Meja kini ditandai Terisi (Merah).'
      }`,
      variant: 'success',
    });

    setCart([]);
    setCustomerName('Pelanggan Umum');
    setSelectedTable(null);
    setActiveCashierTab('tables');
  };

  const handleQuickChangeTableStatus = async (tableId: string, nextStatus: TableStatus) => {
    const targetTable = tables.find((t) => t.id === tableId);

    // Jika kasir ingin mengosongkan meja yang masih memiliki pesanan Self-Order BELUM dibayar, konfirmasi dulu
    if (nextStatus === 'AVAILABLE' && targetTable?.qrPaymentStatus === 'unpaid') {
      const ok = await showConfirm({
        title: `Kosongkan ${targetTable.name}?`,
        message: `Meja ini masih memiliki pesanan Self-Order (Bayar di Kasir) senilai ${formatCurrency(
          targetTable.totalAmount || 0
        )} yang BELUM diselesaikan pembayarannya. Yakin ingin mengosongkan meja tanpa menagih?`,
        confirmText: 'Ya, Kosongkan Meja',
        cancelText: 'Batal',
        variant: 'danger',
      });
      if (!ok) return;
    }

    // Jika mengosongkan meja yang terhubung ke Self-Order (Lunas Online maupun Belum Bayar), tutup ordernya di Supabase
    if (nextStatus === 'AVAILABLE' && targetTable?.qrOrderIds && targetTable.qrOrderIds.length > 0) {
      const key = normalizeTableKey(targetTable.id || targetTable.name);
      recentlyClearedTableKeysRef.current.set(key, Date.now());
      fetch('/api/order/table-active', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId,
          orderIds: targetTable.qrOrderIds,
          tableNumber: targetTable.id,
          action: 'clear_table',
        }),
      }).catch(() => {});
    }

    // Jika mengosongkan meja yang terhubung ke Reservasi SEATED, tandai selesai di table_reservations
    if (
      nextStatus === 'AVAILABLE' &&
      targetTable?.reservationId &&
      targetTable.status !== 'AVAILABLE'
    ) {
      const key = normalizeTableKey(targetTable.id || targetTable.name);
      recentlyClearedTableKeysRef.current.set(key, Date.now());
      fetch('/api/reservations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reservationId: targetTable.reservationId,
          storeId,
          status: 'COMPLETED',
        }),
      }).catch(() => {});
    }

    const updated = tables.map((t) => {
      if (t.id === tableId) {
        return {
          ...t,
          status: nextStatus,
          ...(nextStatus === 'AVAILABLE'
            ? {
                cartItems: [],
                customerName: '',
                totalAmount: 0,
                duration: '',
                qrOrderIds: undefined,
                qrOrderNumbers: undefined,
                qrPaymentStatus: undefined,
                qrPaidAmount: undefined,
                qrNote: undefined,
                reservationId: undefined,
                reservationCode: undefined,
                reservationTime: undefined,
                reservationPax: undefined,
                reservationDepositPaid: undefined,
                reservationPreOrderFullyPaid: undefined,
              }
            : {}),
          updatedAt: new Date().toISOString(),
        };
      }
      return t;
    });
    saveTablesLocally(updated);
    if (selectedTable?.id === tableId) {
      if (nextStatus === 'AVAILABLE') {
        setSelectedTable(null);
      } else {
        setSelectedTable((prev) => (prev ? { ...prev, status: nextStatus } : null));
      }
    }
  };

  const handleCompleteTransaction = () => {
    const isFinanceUnlocked = Boolean(settings?.unlockedFeatures?.includes('advanced_reports'));
    const isShiftRequired = settings?.requireCashierShift === undefined ? true : Boolean(settings.requireCashierShift);
    if (isFinanceUnlocked && isShiftRequired && !activeShift) {
      void showAlert({
        title: 'Shift Kasir Belum Dibuka',
        message: 'Pengaturan toko mewajibkan kasir membuka shift terlebih dahulu di menu Kas & Keuangan sebelum memproses transaksi.',
        variant: 'warning',
      });
      if (onOpenFinanceTab) onOpenFinanceTab();
      return;
    }

    if (isOfflineMode && paymentMethod !== 'TUNAI') {
      void showAlert({
        title: 'Mode Offline Aktif',
        message: 'Koneksi internet tidak terhubung. Hanya metode pembayaran Tunai (Cash) yang dapat digunakan.',
        variant: 'warning',
      });
      setPaymentMethod('TUNAI');
      return;
    }

    if (amountPaid < totalAmount && paymentMethod === 'TUNAI') {
      void showAlert({
        title: 'Pembayaran Kurang',
        message: 'Jumlah pembayaran kurang dari total belanja.',
        variant: 'warning',
      });
      return;
    }

    const defaultCustomerLabel =
      selectedTier === 'agen'
        ? 'Pelanggan Agen'
        : selectedTier === 'member'
        ? 'Pelanggan Member'
        : 'Pelanggan Umum';

    const finalCustomerName = selectedTable
      ? `${selectedTable.name}${customerName && customerName !== selectedTable.name && customerName !== defaultCustomerLabel ? ` (${customerName})` : ''}`
      : (customerName.trim() || defaultCustomerLabel);

    const transaction: Transaction = {
      id: `trx-${Date.now()}`,
      invoiceNumber: generateInvoiceNumber(),
      createdAt: new Date().toISOString(),
      cashierName: settings.cashierName,
      customerName: finalCustomerName,
      customerTier: selectedTier,
      items: cart.map((item) => {
        const itemPrice = item.selectedPrice ?? getProductPriceForTier(item.product, item.priceTier || selectedTier);
        return {
          productId: item.product.id,
          productName: item.product.name,
          quantity: item.quantity,
          sellPrice: itemPrice,
          subtotal: itemPrice * item.quantity,
          priceTier: item.priceTier || selectedTier,
          note: item.note?.trim() || undefined,
        };
      }),
      subtotal,
      discountAmount,
      taxAmount,
      totalAmount,
      paymentMethod,
      amountPaid: paymentMethod === 'TUNAI' ? amountPaid : totalAmount,
      changeAmount: paymentMethod === 'TUNAI' ? changeAmount : 0,
      shiftId: activeShift?.id,
      note: [
        selectedTable ? `Meja: ${selectedTable.name}` : '',
        selectedTable?.reservationCode ? `Reservasi #${selectedTable.reservationCode}` : '',
        reservationDepositDeduction > 0
          ? `DP Terbayar -${formatCurrency(reservationDepositDeduction)}`
          : '',
        promoDiscountAmount > 0 && promoCalc.summaryLabels.length > 0
          ? `Promo: ${promoCalc.summaryLabels.join(' + ')} (-${formatCurrency(promoDiscountAmount)})`
          : '',
      ]
        .filter(Boolean)
        .join(' • ') || undefined,
    };

    // Deduct stock for all items
    cart.forEach((item) => {
      onUpdateProductStock(item.product.id, item.quantity);
    });

    // Kirim ke Layar Dapur (KDS) — anti-dobel jika meja sudah pernah Simpan Pesanan (Open Bill) atau Self-Order QR
    const prevHeldTable = selectedTable
      ? tables.find((t) => t.id === selectedTable.id)
      : undefined;
    const prevItemsForDelta = activeQrTakeawayOrder
      ? activeQrTakeawayOrder.cartItems
      : prevHeldTable?.qrPaymentStatus === 'paid_online'
      ? undefined
      : prevHeldTable?.cartItems;
    const itemsForKitchen = computeKitchenDeltaItems(cart, prevItemsForDelta);
    if (itemsForKitchen.length > 0) {
      dispatchToKitchen(itemsForKitchen, {
        orderNumber: transaction.invoiceNumber,
        tableName: selectedTable ? selectedTable.name : 'Takeaway',
        customerName: finalCustomerName,
      });
    }

    // Jika transaksi berasal dari Antrean QR Takeaway ("Bayar di Kasir"), tandai lunas & selesai di table_orders
    if (activeQrTakeawayOrder) {
      recentlyClearedTakeawayIdsRef.current.set(activeQrTakeawayOrder.id, Date.now());
      setQrTakeawayOrders((prev) => prev.filter((o) => o.id !== activeQrTakeawayOrder.id));
      fetch('/api/order/table-active', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId,
          orderIds: [activeQrTakeawayOrder.id],
          action: 'mark_paid_cashier',
        }),
      }).catch(() => {});
      setActiveQrTakeawayOrder(null);
    }

    // Jika transaksi berasal dari Simpan Pesanan Tanpa Meja (Hold Order), hapus dari daftar Hold
    if (activeHoldOrderId) {
      const completedId = activeHoldOrderId;
      saveHeldOrdersLocally(heldOrders.filter((o) => o.id !== completedId));
      setActiveHoldOrderId(null);
      if (storeId && !completedId.startsWith('hold-')) {
        fetch(`/api/order/held?storeId=${encodeURIComponent(storeId)}&id=${encodeURIComponent(completedId)}&action=complete`, {
          method: 'DELETE',
        }).catch(() => {});
      }
    }

    // Jika meja berasal dari Self-Order "Bayar di Kasir", tandai lunas & selesai di table_orders Supabase
    if (
      prevHeldTable?.qrPaymentStatus === 'unpaid' &&
      prevHeldTable.qrOrderIds &&
      prevHeldTable.qrOrderIds.length > 0
    ) {
      const key = normalizeTableKey(prevHeldTable.id || prevHeldTable.name);
      recentlyClearedTableKeysRef.current.set(key, Date.now());
      fetch('/api/order/table-active', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId,
          orderIds: prevHeldTable.qrOrderIds,
          tableNumber: prevHeldTable.id,
          action: 'mark_paid_cashier',
        }),
      }).catch(() => {});
    }

    // Auto-release meja jika opsi aktif
    if (selectedTable && autoReleaseTableOnPay) {
      if (prevHeldTable?.reservationId) {
        const key = normalizeTableKey(prevHeldTable.id || prevHeldTable.name);
        recentlyClearedTableKeysRef.current.set(key, Date.now());
        fetch('/api/reservations', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reservationId: prevHeldTable.reservationId,
            storeId,
            status: 'COMPLETED',
          }),
        }).catch(() => {});
      }

      if (prevHeldTable?.qrPaymentStatus === 'paid_online' && prevHeldTable.qrOrderIds?.length) {
        const key = normalizeTableKey(prevHeldTable.id || prevHeldTable.name);
        recentlyClearedTableKeysRef.current.set(key, Date.now());
        fetch('/api/order/table-active', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            storeId,
            orderIds: prevHeldTable.qrOrderIds,
            tableNumber: prevHeldTable.id,
            action: 'clear_table',
          }),
        }).catch(() => {});
      }

      const nextTables = tables.map((t) => {
        if (t.id === selectedTable.id) {
          return {
            ...t,
            status: 'AVAILABLE' as TableStatus,
            customerName: '',
            cartItems: [],
            totalAmount: 0,
            duration: '',
            qrOrderIds: undefined,
            qrOrderNumbers: undefined,
            qrPaymentStatus: undefined,
            qrPaidAmount: undefined,
            qrNote: undefined,
            reservationId: undefined,
            reservationCode: undefined,
            reservationTime: undefined,
            reservationPax: undefined,
            reservationDepositPaid: undefined,
            reservationPreOrderFullyPaid: undefined,
            updatedAt: new Date().toISOString(),
          };
        }
        return t;
      });
      saveTablesLocally(nextTables);
      setSelectedTable(null);
    }

    // Catat pemakaian promo/voucher ke server jika online
    if (!isOfflineMode && promoCalc.appliedPromoIds.length > 0) {
      fetch('/api/promotions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'increment_usage',
          storeId,
          promoIds: promoCalc.appliedPromoIds,
        }),
      }).catch(() => {});
    }

    onSaveTransaction(transaction);
    setIsCheckoutModalOpen(false);
    clearCart();
    setAppliedVoucherCode('');
    setCustomerName('Pelanggan Umum');
    onOpenReceipt(transaction);
  };

  return (
    <div className="flex-1 flex flex-col lg:flex-row h-[calc(100dvh-3.5rem)] lg:h-full min-h-0 overflow-hidden">
      {/* LEFT: Product Catalog or Table Floor Plan */}
      <div className="flex-1 flex flex-col p-3 sm:p-4 lg:p-5 min-h-0 overflow-hidden bg-slate-50">
        
        {/* Cashier Tab Switcher: Menu Produk vs Denah Meja */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
          <div className="flex items-center bg-slate-200/80 p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setActiveCashierTab('catalog')}
              className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                activeCashierTab === 'catalog'
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Menu Produk</span>
            </button>

            {isTableManagementUnlocked && (
              <button
                type="button"
                onClick={() => setActiveCashierTab('tables')}
                className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                  activeCashierTab === 'tables'
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>QR Meja</span>
                <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-amber-950 text-[10px] font-black">
                  {tables.filter((t) => t.status === 'OCCUPIED' || t.status === 'BILLING').length} Terisi
                </span>
              </button>
            )}
          </div>

          {settings?.unlockedFeatures?.includes('advanced_reports') && onOpenFinanceTab && (
            <button
              type="button"
              onClick={onOpenFinanceTab}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                activeShift
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                  : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>
                {activeShift
                  ? `Shift Aktif: ${activeShift.cashierName}`
                  : 'Shift Belum Dibuka'}
              </span>
            </button>
          )}

          {/* Quick status counter or upgrade button */}
          <div className="flex items-center gap-2.5 flex-wrap">
            {isKdsUnlocked && isOfflineMode && (
              <div
                title="Perangkat kasir sedang offline, pesanan tidak terkirim otomatis ke Layar Dapur"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-extrabold shadow-2xs"
              >
                <WifiOff className="w-3.5 h-3.5 text-amber-600" />
                <span>KDS Offline</span>
              </div>
            )}
            {isHomeDeliveryUnlocked && !isOfflineMode && activeDeliveryCount > 0 && (
              <div
                title="Ada pesanan Pesan Antar aktif — buka menu Pesan Antar di sidebar"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-600 text-white text-[11px] font-extrabold shadow-xs"
              >
                <span>🛵 {activeDeliveryCount} Delivery Aktif</span>
              </div>
            )}
            {isReservationUnlocked && !isOfflineMode && todayReservations.length > 0 && (
              <div
                title="Ada reservasi meja aktif hari ini — buka menu Reservasi di sidebar"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-violet-600 text-white text-[11px] font-extrabold shadow-xs"
              >
                <CalendarCheck className="w-3.5 h-3.5" />
                <span>{todayReservations.length} Reservasi Hari Ini</span>
              </div>
            )}
            {isKdsUnlocked && !isOfflineMode && kitchenReadyCount > 0 && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-600 text-white text-[11px] font-extrabold shadow-xs animate-pulse">
                <ChefHat className="w-3.5 h-3.5" />
                <span>{kitchenReadyCount} Siap Antar</span>
              </div>
            )}

          {isTableManagementUnlocked ? (
            <div className="hidden sm:flex items-center gap-3 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                <span className="text-slate-600 text-[11px] font-medium">
                  <b className="text-slate-800">{tables.filter((t) => t.status === 'AVAILABLE').length}</b> Kosong
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span>
                <span className="text-slate-600 text-[11px] font-medium">
                  <b className="text-slate-800">{tables.filter((t) => t.status === 'OCCUPIED').length}</b> Terisi
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                <span className="text-slate-600 text-[11px] font-medium">
                  <b className="text-slate-800">{tables.filter((t) => t.status === 'BILLING').length}</b> Billing
                </span>
              </div>
            </div>
          ) : isOwner ? (
            <button
              type="button"
              onClick={() => setIsTableUpgradeModalOpen(true)}
              className="text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-3 py-1 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-2xs"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              <span>Buka Add-On Manajemen Meja</span>
            </button>
          ) : null}
          </div>
        </div>

        {/* Antrean Khusus QR Takeaway (Bayar di Kasir) — Tidak menyentuh Denah Meja */}
        {qrTakeawayOrders.length > 0 && (
          <div className="mb-3.5 p-2.5 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-950">
                <QrCode className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>Antrean QR Takeaway — Belum Bayar ({qrTakeawayOrders.length})</span>
              </div>
              <span className="text-[10px] font-semibold text-amber-700">
                Tanpa Meja • Klik untuk tagih di kasir
              </span>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              {qrTakeawayOrders.map((ord) => {
                const isActive = activeQrTakeawayOrder?.id === ord.id;
                const qtyTotal = ord.cartItems.reduce((s, it) => s + it.quantity, 0);
                return (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => void handleLoadQrTakeawayOrder(ord)}
                    className={`shrink-0 flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition-all ${
                      isActive
                        ? 'bg-amber-500 text-slate-950 border-amber-600 shadow-xs'
                        : 'bg-white hover:bg-amber-100/70 text-slate-900 border-amber-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold truncate max-w-[140px]">
                        🥡 {ord.customerName}
                      </div>
                      <div
                        className={`text-[10px] font-semibold ${
                          isActive ? 'text-slate-900' : 'text-slate-500'
                        }`}
                      >
                        {qtyTotal} item • {formatCurrency(ord.totalAmount)}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-1 rounded-lg text-[10px] font-extrabold shrink-0 ${
                        isActive
                          ? 'bg-slate-950 text-amber-300'
                          : 'bg-amber-500 text-slate-950'
                      }`}
                    >
                      Tagih
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Antrean Pesanan Tersimpan Tanpa Meja (Hold Order) — Hanya tampil jika Modul Meja belum aktif */}
        {!isTableManagementUnlocked && heldOrders.length > 0 && (() => {
          const q = holdSearchQuery.trim().toLowerCase();
          const filteredHeldOrders = q
            ? heldOrders.filter(
                (ord) =>
                  ord.label.toLowerCase().includes(q) ||
                  ord.customerName.toLowerCase().includes(q) ||
                  ord.cartItems.some((it) => it.product.name.toLowerCase().includes(q))
              )
            : heldOrders;

          return (
            <div className="mb-3.5 p-2.5 rounded-2xl bg-indigo-50 border border-indigo-200 flex flex-col gap-2 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-950">
                  <Bookmark className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span>Pesanan Tersimpan — Tanpa Meja ({heldOrders.length})</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3 h-3 text-indigo-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Cari nama / menu..."
                      value={holdSearchQuery}
                      onChange={(e) => setHoldSearchQuery(e.target.value)}
                      className="w-40 sm:w-48 pl-7 pr-6 py-1 rounded-lg bg-white border border-indigo-200 text-base sm:text-[11px] text-slate-800 placeholder-slate-400 focus:outline-hidden focus:ring-1 focus:ring-indigo-400"
                    />
                    {holdSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setHoldSearchQuery('')}
                        title="Hapus pencarian"
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400 hover:text-slate-600 px-1"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  <span className="hidden sm:inline text-[10px] font-semibold text-indigo-700">
                    Klik untuk muat
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                {filteredHeldOrders.length === 0 ? (
                  <div className="w-full py-2 text-center text-[11px] font-medium text-indigo-700">
                    Tidak ada pesanan tersimpan yang cocok dengan &ldquo;{holdSearchQuery}&rdquo;.
                  </div>
                ) : (
                  filteredHeldOrders.map((ord) => {
                    const isActive = activeHoldOrderId === ord.id;
                    const qtyTotal = ord.cartItems.reduce((s, it) => s + it.quantity, 0);
                    return (
                      <div
                        key={ord.id}
                        className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border transition-all ${
                          isActive
                            ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                            : 'bg-white hover:bg-indigo-100/70 text-slate-900 border-indigo-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleLoadHeldOrder(ord)}
                          className="text-left min-w-0 pr-1"
                        >
                          <div className="text-xs font-extrabold truncate max-w-[140px]">
                            {ord.label} <span className={`font-normal ${isActive ? 'text-indigo-200' : 'text-slate-400'}`}>• {ord.savedAt}</span>
                          </div>
                          <div className={`text-[10px] font-semibold ${isActive ? 'text-indigo-100' : 'text-slate-500'}`}>
                            {qtyTotal} item • {formatCurrency(ord.totalAmount)}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteHeldOrder(ord.id)}
                          title="Hapus pesanan tersimpan"
                          className={`p-1 rounded-lg text-xs font-bold ${
                            isActive ? 'text-indigo-200 hover:text-white' : 'text-slate-400 hover:text-rose-600'
                          }`}
                        >
                          ✕
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })()}

        {/* VIEW 1: DENAH MEJA (JIKA TAB MEJA AKTIF) */}
        {activeCashierTab === 'tables' ? (
          <div className="flex-1 flex flex-col overflow-hidden bg-white rounded-2xl border border-slate-200 shadow-xs">
            {/* Table Filter Bar */}
            <div className="p-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 shrink-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <span className="text-slate-500 text-[11px] mr-1">Filter:</span>
                {(['ALL', 'AVAILABLE', 'OCCUPIED', 'BILLING'] as const).map((filter) => {
                  const count = filter === 'ALL' 
                    ? tables.length 
                    : tables.filter((t) => t.status === filter).length;
                  const label = filter === 'ALL' ? 'Semua' : filter === 'AVAILABLE' ? '🟢 Kosong' : filter === 'OCCUPIED' ? '🔴 Terisi' : '🟡 Billing';
                  return (
                    <button
                      key={filter}
                      type="button"
                      onClick={() => setTableFilter(filter)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                        tableFilter === filter
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {label} ({count})
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 text-[11px] text-slate-500">
                {!isOfflineMode && (
                  <button
                    type="button"
                    onClick={() => void syncActiveQrOrders()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 font-semibold transition-colors"
                    title="Segarkan pesanan masuk dari Self-Order QR Meja"
                  >
                    <QrCode className="w-3 h-3 text-emerald-600" />
                    <span>Sync QR</span>
                  </button>
                )}
                <span className="hidden md:inline">💡 Klik kartu meja untuk mengisi pesanan atau cek tagihan</span>
              </div>
            </div>

            {/* Tables Grid */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4">
                {tables
                  .filter((t) => tableFilter === 'ALL' || t.status === tableFilter)
                  .map((t) => {
                    const isSelected = selectedTable?.id === t.id;
                    const isAvail = t.status === 'AVAILABLE';
                    const isOccupied = t.status === 'OCCUPIED';
                    const isQrPaidOnline = t.qrPaymentStatus === 'paid_online';
                    const isQrUnpaid = t.qrPaymentStatus === 'unpaid';
                    const isReservedUpcoming = isAvail && Boolean(t.reservationId);
                    const isReservedSeated = !isAvail && Boolean(t.reservationId);

                    return (
                      <div
                        key={t.id}
                        onClick={() => void handleSelectTable(t)}
                        className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between ${
                          isReservedUpcoming
                            ? 'bg-violet-50/50 border-violet-300 hover:border-violet-500'
                            : isAvail
                            ? 'bg-emerald-50/40 border-emerald-200 hover:border-emerald-400'
                            : isQrPaidOnline
                            ? 'bg-teal-50/50 border-teal-300 hover:border-teal-500'
                            : isOccupied
                            ? 'bg-rose-50/40 border-rose-200 hover:border-rose-400'
                            : 'bg-amber-50/40 border-amber-300 hover:border-amber-400'
                        } ${isSelected ? 'ring-2 ring-emerald-500 shadow-md scale-[1.01]' : 'shadow-2xs hover:shadow-md'}`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1 mb-2">
                            <span className="font-extrabold text-sm text-slate-900 truncate">{t.name}</span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                                isReservedUpcoming
                                  ? 'bg-violet-100 text-violet-800'
                                  : isAvail
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : isOccupied
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {isReservedUpcoming
                                ? `🟣 Reserved ${t.reservationTime || ''}`
                                : isAvail
                                ? '🟢 Kosong'
                                : isOccupied
                                ? '🔴 Terisi'
                                : '🟡 Billing'}
                            </span>
                          </div>

                          {/* Badge status Self-Order QR & Reservasi */}
                          {isQrPaidOnline && (
                            <div className="mb-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-extrabold shadow-2xs">
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              <span>Lunas Online (QR)</span>
                            </div>
                          )}
                          {isQrUnpaid && (
                            <div className="mb-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-extrabold shadow-2xs">
                              <QrCode className="w-3 h-3 shrink-0" />
                              <span>QR • Belum Bayar</span>
                            </div>
                          )}
                          {(isReservedUpcoming || isReservedSeated) && (
                            <div className="mb-2 flex flex-wrap gap-1">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-600 text-white text-[10px] font-extrabold shadow-2xs">
                                <CalendarCheck className="w-3 h-3 shrink-0" />
                                <span>
                                  #{t.reservationCode} • {t.reservationPax || 2} Org
                                </span>
                              </span>
                              {t.reservationDepositPaid && t.reservationDepositPaid > 0 ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                                  {t.reservationPreOrderFullyPaid
                                    ? '✓ Pre-Order Lunas'
                                    : `✓ DP ${formatCurrency(t.reservationDepositPaid)}`}
                                </span>
                              ) : null}
                            </div>
                          )}

                          <div className="text-[11px] text-slate-500 space-y-0.5">
                            {isTableLayoutUnlocked &&
                              typeof t.capacity === 'number' &&
                              t.capacity > 0 && (
                                <p className="font-medium text-slate-600">
                                  Kapasitas: {t.capacity} Kursi
                                  {t.area ? ` • ${t.area}` : ''}
                                </p>
                              )}
                            {isTableLayoutUnlocked && t.isBookable === false && (
                              <p className="text-[10px] font-bold text-amber-700">
                                🔒 Khusus Walk-In
                              </p>
                            )}
                            {t.customerName ? (
                              <p className="font-semibold text-slate-800 truncate">
                                👤 {t.customerName}
                              </p>
                            ) : (
                              <p className="text-slate-400 italic">Siap dipakai tamu baru</p>
                            )}
                            {t.qrNote && (
                              <p className="text-[10px] text-amber-800 bg-amber-100/70 px-1.5 py-0.5 rounded truncate">
                                📝 {t.qrNote}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="pt-3 mt-3 border-t border-slate-200/60 space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[10px] text-slate-500">
                              {t.cartItems && t.cartItems.length > 0
                                ? `${t.cartItems.reduce((a, b) => a + b.quantity, 0)} item`
                                : 'Belum ada item'}
                            </span>
                            <span
                              className={`font-bold ${
                                isQrPaidOnline ? 'text-emerald-700' : 'text-slate-900'
                              }`}
                            >
                              {formatCurrency(t.totalAmount || 0)}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => void handleSelectTable(t)}
                              className={`py-1.5 px-2 font-bold text-[11px] rounded-lg border shadow-2xs transition-colors flex items-center justify-center gap-1 ${
                                isQrUnpaid
                                  ? 'bg-amber-500 hover:bg-amber-600 text-white border-amber-500'
                                  : 'bg-white hover:bg-emerald-50 hover:text-emerald-700 text-slate-800 border-slate-200'
                              }`}
                            >
                              <span>
                                {isAvail
                                  ? 'Mulai Pesan'
                                  : isQrUnpaid
                                  ? 'Tagih & Bayar'
                                  : isQrPaidOnline
                                  ? 'Lihat / Tambah'
                                  : 'Buka Pesanan'}
                              </span>
                            </button>

                            {isReservedUpcoming && t.reservationId ? (
                              <button
                                type="button"
                                disabled={isOfflineMode || checkingInReservationId === t.reservationId}
                                onClick={() =>
                                  void handleQuickCheckInReservation(t.reservationId!, t.name)
                                }
                                className="py-1.5 px-2 bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-bold text-[10px] rounded-lg transition-colors"
                              >
                                {checkingInReservationId === t.reservationId
                                  ? 'Check-In...'
                                  : 'Check-In Tamu'}
                              </button>
                            ) : isAvail ? (
                              <button
                                type="button"
                                onClick={() => void handleQuickChangeTableStatus(t.id, 'OCCUPIED')}
                                className="py-1.5 px-2 bg-slate-100 hover:bg-slate-200 text-slate-600 font-semibold text-[10px] rounded-lg transition-colors"
                              >
                                Tandai Terisi
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleQuickChangeTableStatus(t.id, 'AVAILABLE')}
                                className={`py-1.5 px-2 font-bold text-[10px] rounded-lg transition-colors ${
                                  isQrPaidOnline
                                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs'
                                    : 'bg-emerald-100 hover:bg-emerald-200 text-emerald-800'
                                }`}
                              >
                                Kosongkan
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            {/* Bottom Footer Info Meja */}
            <div className="p-2.5 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500 flex items-center justify-between px-4">
              <span>
                Kapasitas Terpakai:{' '}
                <b className="text-slate-800">
                  {tables.filter((t) => t.status !== 'AVAILABLE').length} dari {tables.length} Meja
                </b>
              </span>
              <button
                type="button"
                onClick={() => setActiveCashierTab('catalog')}
                className="text-emerald-700 font-bold hover:underline"
              >
                Lihat Menu Produk →
              </button>
            </div>
          </div>
        ) : (
          /* VIEW 2: KATALOG PRODUK */
          <>
            {/* Banner Meja Aktif jika meja terpilih */}
            {isTableManagementUnlocked && selectedTable && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2 mb-3.5 flex items-center justify-between text-xs animate-in fade-in">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span className="text-emerald-900">
                    Sedang melayani untuk: <b className="font-bold text-emerald-800">{selectedTable.name}</b>
                    {selectedTable.customerName ? ` (${selectedTable.customerName})` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveCashierTab('tables')}
                  className="text-[11px] text-emerald-700 font-bold hover:underline"
                >
                  Ganti Meja ↺
                </button>
              </div>
            )}

            {/* Promotional Banner jika Add-on Belum Dibeli */}
            {isOwner && !isTableManagementUnlocked && (
              <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-xl px-4 py-2.5 mb-3.5 flex flex-wrap items-center justify-between gap-2.5 text-xs animate-in fade-in">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center font-bold text-sm shrink-0">
                    🪑
                  </div>
                  <div>
                    <span className="font-bold text-amber-950 block">Kelola Keterisian Meja Kafe / Resto Lebih Praktis</span>
                    <span className="text-[11px] text-amber-800">Pantau meja kosong, terisi, dan durasi tamu secara real-time dengan Add-On Manajemen Meja.</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsTableUpgradeModalOpen(true)}
                  className="px-3 py-1.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 font-bold rounded-xl text-[11px] shadow-xs shrink-0 transition-transform active:scale-95"
                >
                  Buka Kunci Add-On
                </button>
              </div>
            )}

            {/* Search & Barcode Bar */}
            <div className="flex flex-col sm:flex-row gap-3 mb-4">
              <form onSubmit={handleBarcodeSubmit} className="flex-1 relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  ref={barcodeInputRef}
                  type="text"
                  placeholder="Cari nama produk atau scan barcode (Enter)..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-10 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500 focus:border-transparent shadow-xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600"
                  >
                    ✕
                  </button>
                )}
              </form>

              {/* Quick Barcode Scanner badge */}
              <div className="hidden sm:flex items-center gap-1.5 px-3 py-2 bg-emerald-50 text-emerald-800 rounded-xl text-xs font-medium border border-emerald-200">
                <Barcode className="w-4 h-4 text-emerald-600" />
                <span>Barcode Scanner Ready</span>
              </div>
            </div>

            {/* Categories Tabs */}
            <div className="pb-2 mb-4">
              <CategoryFilterBar
                categories={categories}
                selectedCategory={selectedCategory}
                onSelectCategory={(cat) => setSelectedCategory(cat)}
                size="md"
              />
            </div>

            {/* Product Grid */}
            <div className="flex-1 overflow-y-auto pr-1 pb-20 lg:pb-0">
              {filteredProducts.length === 0 ? (
                <div className="h-64 flex flex-col items-center justify-center text-slate-400">
                  <ShoppingBag className="w-12 h-12 stroke-[1.5] mb-2" />
                  <p className="text-sm font-medium">Tidak ada produk ditemukan</p>
                  <p className="text-xs text-slate-400 mt-1">Coba kata kunci atau kategori lain</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {filteredProducts.map((product) => {
                    const inCart = cart.find((item) => item.product.id === product.id);
                    const availStock = getAvailableStock(product);
                    const isOutOfStock = availStock <= 0;

                    return (
                      <div
                        key={product.id}
                        role="button"
                        tabIndex={isOutOfStock ? -1 : 0}
                        aria-disabled={isOutOfStock}
                        onClick={() => {
                          if (!isOutOfStock) addToCart(product);
                        }}
                        onKeyDown={(e) => {
                          if (!isOutOfStock && (e.key === 'Enter' || e.key === ' ')) {
                            e.preventDefault();
                            addToCart(product);
                          }
                        }}
                        className={`relative flex flex-col justify-between text-left p-3.5 rounded-2xl bg-white border transition-all text-slate-800 shadow-xs ${
                          isOutOfStock
                            ? 'opacity-60 cursor-not-allowed bg-slate-100'
                            : 'cursor-pointer hover:shadow-md hover:border-emerald-300'
                        } ${inCart ? 'border-emerald-500 ring-1 ring-emerald-500' : 'border-slate-200'}`}
                      >
                        {/* Badge Stock / InCart */}
                        <div className="flex items-center justify-between gap-1 w-full mb-2">
                          <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                            {product.category}
                          </span>
                          {isOutOfStock ? (
                            <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-md">
                              Habis
                            </span>
                          ) : (
                            <span className="text-[10px] font-medium text-slate-500">
                              Stok: {availStock} {product.unit}
                            </span>
                          )}
                        </div>

                        {/* Foto / Color dot & Name */}
                        <div className="flex items-start gap-2.5 my-1">
                          {product.image ? (
                            <img
                              src={product.image}
                              alt={product.name}
                              className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div
                              className={`w-3.5 h-3.5 rounded-full shrink-0 mt-1 ${
                                product.color || 'bg-emerald-500'
                              }`}
                            />
                          )}
                          <h4 className="font-semibold text-sm line-clamp-2 leading-snug">
                            {product.name}
                          </h4>
                        </div>

                        {/* Price & Cart counter */}
                        {(() => {
                          const tierPrice = getProductPriceForTier(product, selectedTier);
                          const isTierActive = settings.enableMultiTierPricing && selectedTier !== 'customer' && product.sellPrice !== tierPrice;
                          const autoPromo =
                            isPromoUnlocked && !isTierActive
                              ? getBestAutoPromoForProduct(storePromotions, product)
                              : null;

                          return (
                            <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between w-full">
                              <div className="flex flex-col">
                                {isTierActive ? (
                                  <>
                                    <span className="text-[10px] line-through text-slate-400 leading-none">
                                      {formatCurrency(product.sellPrice)}
                                    </span>
                                    <div className="flex items-center gap-1 mt-0.5">
                                      <span className={`text-sm font-bold ${
                                        selectedTier === 'agen' ? 'text-blue-700' : 'text-purple-700'
                                      }`}>
                                        {formatCurrency(tierPrice)}
                                      </span>
                                      <span className={`text-[9px] font-bold px-1 py-0.2 rounded uppercase ${
                                        selectedTier === 'agen' ? 'bg-blue-100 text-blue-800' : 'bg-purple-100 text-purple-800'
                                      }`}>
                                        {selectedTier}
                                      </span>
                                    </div>
                                  </>
                                ) : autoPromo ? (
                                  <>
                                    <div className="flex items-center gap-1">
                                      <span className="text-[10px] line-through text-slate-400 leading-none">
                                        {formatCurrency(product.sellPrice)}
                                      </span>
                                      <span className="text-[9px] font-extrabold px-1.5 py-0.2 rounded-full bg-rose-100 text-rose-700">
                                        {autoPromo.promo.badgeLabel}
                                      </span>
                                    </div>
                                    <span className="text-sm font-bold text-rose-600 mt-0.5">
                                      {formatCurrency(autoPromo.finalUnitPrice)}
                                    </span>
                                  </>
                                ) : (
                                  <span className="text-sm font-bold text-emerald-700">
                                    {formatCurrency(product.sellPrice)}
                                  </span>
                                )}
                              </div>
                              {inCart && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-0.5 bg-emerald-600 text-white rounded-full p-0.5 shadow-xs shrink-0"
                                >
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      updateQuantity(product.id, -1);
                                    }}
                                    className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-emerald-700 active:scale-95 font-bold text-sm leading-none cursor-pointer"
                                    aria-label={`Kurangi ${product.name}`}
                                  >
                                    -
                                  </button>
                                  <span className="min-w-[20px] text-center text-xs font-bold tabular-nums px-0.5">
                                    {inCart.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={inCart.quantity >= availStock}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      updateQuantity(product.id, 1);
                                    }}
                                    className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-emerald-700 active:scale-95 font-bold text-sm leading-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                    aria-label={`Tambah ${product.name}`}
                                  >
                                    +
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* MOBILE/TABLET STICKY BOTTOM CART BAR */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-sm border-t border-slate-200 px-3 py-2.5 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
            <ShoppingBag className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>{cart.reduce((a, b) => a + b.quantity, 0)} item</span>
            {selectedTable && (
              <span className="truncate text-emerald-700 font-semibold">• Meja {selectedTable.name}</span>
            )}
          </div>
          <div className="text-sm font-extrabold text-slate-900 tabular-nums">
            {formatCurrency(totalAmount)}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsMobileCartOpen(true)}
          className="px-4 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold text-xs rounded-xl shadow-sm hover:from-emerald-700 hover:to-teal-700 active:scale-98 flex items-center gap-1.5 shrink-0"
        >
          <span>Lihat Keranjang</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* RIGHT: Cart & Checkout Sidebar (Drawer on < lg, Sidebar on lg+) */}
      <div
        className={`${
          isMobileCartOpen ? 'fixed inset-0 z-40 flex overscroll-contain' : 'hidden lg:flex'
        } w-full lg:static lg:w-80 xl:w-[400px] 2xl:w-[420px] bg-white border-t lg:border-t-0 lg:border-l border-slate-200 flex-col lg:h-full min-h-0 overflow-hidden shadow-lg shrink-0`}
      >
        {/* Cart Header */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-emerald-600" />
            <h3 className="font-bold text-base text-slate-900">Keranjang Kasir</h3>
            <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full font-semibold">
              {cart.reduce((a, b) => a + b.quantity, 0)} item
            </span>
          </div>
          <div className="flex items-center gap-2">
            {cart.length > 0 && (
              <button
                onClick={clearCart}
                className="text-xs text-rose-600 hover:text-rose-700 flex items-center gap-1 font-medium"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsMobileCartOpen(false)}
              className="lg:hidden px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
            >
              Tutup
            </button>
          </div>
        </div>

        {/* Table Selector Box (Saat Add-On Aktif) vs Teaser Promo (Saat Terkunci) */}
        {isTableManagementUnlocked ? (
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
                  selectedTable
                    ? selectedTable.status === 'AVAILABLE'
                      ? 'bg-emerald-100 text-emerald-800'
                      : selectedTable.status === 'OCCUPIED'
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-amber-100 text-amber-800'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                {selectedTable ? selectedTable.id : '🪑'}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-xs text-slate-900 truncate">
                    {selectedTable ? selectedTable.name : 'Dine-In / Meja'}
                  </span>
                  {selectedTable && (
                    <span
                      className={`px-1.5 py-0.2 rounded-md text-[9px] font-bold shrink-0 ${
                        selectedTable.status === 'AVAILABLE'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : selectedTable.status === 'OCCUPIED'
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}
                    >
                      {selectedTable.status === 'AVAILABLE'
                        ? 'Kosong'
                        : selectedTable.status === 'OCCUPIED'
                        ? 'Terisi'
                        : 'Billing'}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  placeholder="Nama Pelanggan..."
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="text-base lg:text-[11px] text-slate-600 bg-transparent border-0 focus:outline-hidden p-0 font-medium placeholder-slate-400 w-full truncate"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveCashierTab('tables')}
              className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 rounded-lg text-[11px] font-bold border border-slate-200 shadow-2xs transition-colors shrink-0"
            >
              {selectedTable ? 'Ganti' : 'Pilih Meja'}
            </button>
          </div>
        ) : (
          <div className="space-y-0 shrink-0">
            {/* Customer Input Biasa */}
            <div className="px-4 py-2 bg-slate-50 border-b border-slate-100 flex items-center gap-2">
              <User className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                placeholder="Nama Pelanggan / Catatan..."
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full text-base lg:text-xs bg-transparent border-0 focus:outline-hidden text-slate-700 placeholder-slate-400 font-medium"
              />
            </div>

            {/* Locked Add-on Teaser */}
            {isOwner && (
            <div className="px-4 py-1.5 bg-gradient-to-r from-amber-50 to-orange-50 border-b border-amber-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-xs">🪑</span>
                <span className="font-bold text-[11px] text-amber-950">Meja Dine-in</span>
                <span className="px-1.5 py-0.2 rounded-md bg-amber-200/80 text-amber-900 text-[9px] font-extrabold uppercase">
                  PRO
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsTableUpgradeModalOpen(true)}
                className="px-2 py-0.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-md text-[10px] shadow-2xs transition-colors"
              >
                Buka Fitur
              </button>
            </div>
            )}
          </div>
        )}

        {/* Customer Tier / Tipe Harga Switcher (Hanya visible jika Modul Multi-Tier Pricing sudah aktif / dibeli) */}
        {settings.enableMultiTierPricing && (
          <div className="px-4 py-2 bg-slate-50/80 border-b border-slate-200 animate-in fade-in">
            <div className="flex items-center justify-between mb-1.5 text-[11px] font-bold text-slate-700">
              <span>Tipe Harga Jual:</span>
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                selectedTier === 'agen'
                  ? 'bg-blue-100 text-blue-800'
                  : selectedTier === 'member'
                  ? 'bg-purple-100 text-purple-800'
                  : 'bg-emerald-100 text-emerald-800'
              }`}>
                {selectedTier === 'agen' ? '🏢 Harga Agen' : selectedTier === 'member' ? '⭐ Harga Member' : '👤 Customer Umum'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => handleTierChange('customer')}
                className={`py-1.5 px-1.5 rounded-lg border text-center transition-all ${
                  selectedTier === 'customer'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                Customer
              </button>
              <button
                type="button"
                onClick={() => handleTierChange('agen')}
                className={`py-1.5 px-1.5 rounded-lg border text-center transition-all flex items-center justify-center gap-1 ${
                  selectedTier === 'agen'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>🏢 Agen</span>
              </button>
              <button
                type="button"
                onClick={() => handleTierChange('member')}
                className={`py-1.5 px-1.5 rounded-lg border text-center transition-all flex items-center justify-center gap-1 ${
                  selectedTier === 'member'
                    ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>⭐ Member</span>
              </button>
            </div>
          </div>
        )}

        {/* Cart Items List */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-slate-400 py-12">
              <ShoppingBag className="w-12 h-12 stroke-[1.2] mb-3 text-slate-300" />
              <p className="text-sm font-semibold text-slate-600">Keranjang Kosong</p>
              <p className="text-xs text-slate-400 text-center max-w-[200px] mt-1">
                Pilih produk dari katalog di sebelah kiri untuk memulai transaksi.
              </p>
            </div>
          ) : (
            cart.map((item) => {
              const itemPrice = item.selectedPrice ?? getProductPriceForTier(item.product, item.priceTier || selectedTier);
              const isSpecialTier = item.priceTier && item.priceTier !== 'customer';

              return (
                <div
                  key={item.product.id}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-100 hover:border-slate-200 transition-colors space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex-1 pr-2">
                      <div className="flex items-center gap-1.5">
                        <h5 className="font-semibold text-xs text-slate-900 line-clamp-1">
                          {item.product.name}
                        </h5>
                        {isSpecialTier && (
                          <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded uppercase ${
                            item.priceTier === 'agen' ? 'bg-blue-100 text-blue-800' : 'bg-purple-100 text-purple-800'
                          }`}>
                            {item.priceTier}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {formatCurrency(itemPrice)} / {item.product.unit}
                      </p>
                      <p className="text-xs font-bold text-emerald-700 mt-1">
                        {formatCurrency(itemPrice * item.quantity)}
                      </p>
                    </div>

                    {/* Stepper Controls */}
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() =>
                          updateQuantity(
                            item.product.id,
                            item.product.unit.toLowerCase() === 'kg' ? -0.5 : -1
                          )
                        }
                        className="w-7 h-7 rounded-lg bg-white border border-slate-200 text-slate-700 flex items-center justify-center hover:bg-slate-100 active:scale-95 transition-all"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      {item.product.unit.toLowerCase() === 'kg' ||
                      item.product.itemType === 'recipe' ? (
                        <input
                          type="number"
                          step="0.1"
                          min="0.1"
                          value={item.quantity}
                          onChange={(e) =>
                            setExactQuantity(item.product.id, parseFloat(e.target.value))
                          }
                          className="w-14 text-center text-xs font-bold text-slate-800 border border-slate-200 rounded-lg py-1 bg-white"
                        />
                      ) : (
                        <span className="text-xs font-bold w-6 text-center text-slate-800">
                          {item.quantity}
                        </span>
                      )}
                      <button
                        onClick={() =>
                          updateQuantity(
                            item.product.id,
                            item.product.unit.toLowerCase() === 'kg' ? 0.5 : 1
                          )
                        }
                        disabled={item.quantity >= getAvailableStock(item.product)}
                        className="w-7 h-7 rounded-lg bg-white border border-slate-200 text-slate-700 flex items-center justify-center hover:bg-slate-100 active:scale-95 disabled:opacity-40 transition-all"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => removeFromCart(item.product.id)}
                        className="w-7 h-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center ml-0.5 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Per-item Note (e.g. Pedas, Tanpa Bawang) */}
                  {editingNoteProductId === item.product.id ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        autoFocus
                        placeholder="Catatan item (misal: pedas, tanpa bawang)..."
                        value={item.note || ''}
                        onChange={(e) => updateCartItemNote(item.product.id, e.target.value)}
                        onBlur={() => setEditingNoteProductId(null)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'Escape') {
                            setEditingNoteProductId(null);
                          }
                        }}
                        className="flex-1 text-[11px] px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-slate-700 placeholder-slate-400 focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                      />
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setEditingNoteProductId(null);
                        }}
                        className="px-2 py-1 text-[10px] font-bold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
                      >
                        OK
                      </button>
                    </div>
                  ) : item.note?.trim() ? (
                    <button
                      type="button"
                      onClick={() => setEditingNoteProductId(item.product.id)}
                      className="w-full text-left flex items-center gap-1.5 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] hover:bg-amber-100 transition-colors"
                    >
                      <MessageSquare className="w-3 h-3 text-amber-600 shrink-0" />
                      <span className="truncate font-medium">{item.note}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditingNoteProductId(item.product.id)}
                      className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-emerald-700 font-medium transition-colors"
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>+ Catatan</span>
                    </button>
                  )}
                </div>
              );
          })
        )}
      </div>

        {/* Cart Summary & Checkout Footer */}
        <div className="p-4 border-t border-slate-200 bg-slate-50/50 space-y-3 shrink-0">
          {/* Quick Discount Selector */}
          {cart.length > 0 && (
            <div className="flex items-center justify-between text-xs text-slate-600 bg-white p-2 rounded-xl border border-slate-200">
              <span className="flex items-center gap-1 font-medium">
                <Percent className="w-3.5 h-3.5 text-amber-500" />
                Diskon Toko:
              </span>
              <div className="flex gap-1">
                {[0, 5, 10, 15].map((pct) => (
                  <button
                    key={pct}
                    onClick={() => setDiscountPercent(pct)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors ${
                      discountPercent === pct
                        ? 'bg-amber-500 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Pilih Voucher Cepat di Kasir jika Add-On Promosi aktif */}
          {isPromoUnlocked &&
            cart.length > 0 &&
            storePromotions.some((p) => p.mode === 'voucher') && (
              <div className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200/80 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-rose-900">
                  <span className="flex items-center gap-1">
                    <Ticket className="w-3.5 h-3.5 text-rose-600" /> Voucher Aktif
                  </span>
                  {appliedVoucherCode && (
                    <button
                      type="button"
                      onClick={() => setAppliedVoucherCode('')}
                      className="text-[10px] text-rose-600 hover:underline"
                    >
                      Lepas
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {storePromotions
                    .filter((p) => p.mode === 'voucher')
                    .map((v) => {
                      const isPicked = appliedVoucherCode === v.voucherCode;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() =>
                            setAppliedVoucherCode(isPicked ? '' : v.voucherCode)
                          }
                          className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border transition-colors ${
                            isPicked
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-rose-800 border-rose-200 hover:bg-rose-100'
                          }`}
                        >
                          {isPicked ? '✓ ' : ''}
                          {v.voucherCode}
                        </button>
                      );
                    })}
                </div>
                {promoCalc.voucherError && (
                  <p className="text-[10px] text-rose-600 font-semibold">
                    ⚠ {promoCalc.voucherError}
                  </p>
                )}
              </div>
            )}

          {/* Subtotal & Breakdown */}
          <div className="space-y-1.5 text-xs text-slate-600">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="font-semibold text-slate-900">{formatCurrency(subtotal)}</span>
            </div>
            {manualDiscountAmount > 0 && (
              <div className="flex justify-between text-rose-600">
                <span>Diskon Manual ({discountPercent}%)</span>
                <span>-{formatCurrency(manualDiscountAmount)}</span>
              </div>
            )}
            {promoDiscountAmount > 0 && (
              <div className="flex justify-between text-rose-600 font-bold">
                <span className="flex items-center gap-1 truncate pr-2">
                  <Tag className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    Promo ({promoCalc.summaryLabels.join(' + ')})
                  </span>
                </span>
                <span className="shrink-0">-{formatCurrency(promoDiscountAmount)}</span>
              </div>
            )}
            {settings.enableTax && (
              <div className="flex justify-between">
                <span>PPN ({settings.taxPercent}%)</span>
                <span>{formatCurrency(taxAmount)}</span>
              </div>
            )}
            {reservationDepositDeduction > 0 && (
              <div className="flex justify-between text-violet-700 font-bold">
                <span>
                  DP Reservasi {selectedTable?.reservationCode ? `(#${selectedTable.reservationCode})` : ''}
                </span>
                <span>-{formatCurrency(reservationDepositDeduction)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-extrabold text-slate-900 pt-2 border-t border-slate-200">
              <span>Total Bayar</span>
              <span className="text-emerald-700">{formatCurrency(totalAmount)}</span>
            </div>
          </div>

          {/* Opsi Kirim ke Layar Dapur (KDS) jika Add-On KDS aktif */}
          {isKdsUnlocked && (
            isOfflineMode ? (
              <div className="flex items-start gap-2 px-2.5 py-2 bg-amber-50 border border-amber-300 rounded-xl text-amber-950">
                <WifiOff className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="min-w-0 leading-tight">
                  <div className="text-[11px] font-extrabold text-amber-900">
                    KDS Offline — Tidak Terkirim ke Dapur
                  </div>
                  <div className="text-[10px] text-amber-800 mt-0.5">
                    Koneksi internet putus. Harap infokan pesanan ini ke dapur secara manual.
                  </div>
                </div>
              </div>
            ) : (
              <label className="flex items-center justify-between gap-2 px-2.5 py-2 bg-orange-50/80 border border-orange-200 rounded-xl cursor-pointer">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={sendToKitchen}
                    onChange={(e) => setSendToKitchen(e.target.checked)}
                    className="w-4 h-4 text-orange-600 rounded-sm accent-orange-600"
                  />
                  <span className="text-[11px] font-bold text-orange-950 flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5 text-orange-600" />
                    <span>Kirim ke Layar Dapur (KDS)</span>
                  </span>
                </div>
                <span className="text-[10px] font-semibold text-orange-700">
                  {sendToKitchen ? 'Aktif' : 'Lewati'}
                </span>
              </label>
            )
          )}

          {/* Opsi Otomatis Meja jika Add-On aktif & Meja dipilih */}
          {isTableManagementUnlocked && selectedTable && (
            <label className="flex items-center gap-2 p-2 bg-emerald-50/70 border border-emerald-200 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={autoReleaseTableOnPay}
                onChange={(e) => setAutoReleaseTableOnPay(e.target.checked)}
                className="w-4 h-4 text-emerald-600 rounded-sm accent-emerald-600"
              />
              <span className="text-[11px] text-emerald-950 leading-tight">
                <b>Otomatis Kosongkan {selectedTable.name}</b> setelah pembayaran selesai
              </span>
            </label>
          )}

          {/* Action Buttons: Simpan Pesanan (Hold) & Bayar Sekarang */}
          <div className={`grid gap-2 ${!isTableManagementUnlocked || selectedTable ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {(!isTableManagementUnlocked || selectedTable) && (
              <button
                type="button"
                onClick={handleHoldTableOrder}
                disabled={cart.length === 0}
                className="py-3 px-3 bg-slate-200 hover:bg-slate-300 active:scale-98 text-slate-800 font-bold text-xs rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 shadow-xs"
              >
                <Bookmark className="w-4 h-4 text-slate-600" />
                <span>Simpan Pesanan</span>
              </button>
            )}

            <button
              onClick={handleOpenCheckout}
              disabled={cart.length === 0}
              className="w-full flex items-center justify-center gap-2 py-3 bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold text-sm rounded-xl shadow-md hover:from-emerald-700 hover:to-teal-700 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              <span>Bayar Sekarang (F4)</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* CHECKOUT MODAL */}
      {isCheckoutModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full max-h-[90dvh] overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-bold text-lg text-slate-900">Pembayaran Kasir</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pelanggan: <span className="font-semibold text-slate-700">{customerName}</span>
                </p>
              </div>
              <button
                onClick={() => setIsCheckoutModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 sm:p-6 space-y-4 sm:space-y-5 flex-1 min-h-0 overflow-y-auto">
              {/* Total Due Highlight */}
              <div className="text-center p-4 bg-emerald-50 rounded-2xl border border-emerald-100">
                <span className="text-xs font-semibold text-emerald-800 uppercase tracking-wider">
                  Total Tagihan
                </span>
                <div className="text-3xl font-extrabold text-emerald-700 mt-1">
                  {formatCurrency(totalAmount)}
                </div>
              </div>

              {/* Payment Methods Tabs */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Metode Pembayaran
                  </label>
                  {isOfflineMode && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                      <WifiOff className="w-3 h-3 text-amber-600" />
                      Mode Offline
                    </span>
                  )}
                </div>

                {isOfflineMode && (
                  <div className="mb-2.5 flex items-center gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] leading-snug">
                    <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Internet terputus. Hanya pembayaran <b>Tunai (Cash)</b> yang aktif dalam mode offline.</span>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2">
                  <button
                    onClick={() => setPaymentMethod('TUNAI')}
                    className={`flex flex-col items-center justify-center p-3 rounded-xl border text-xs font-bold gap-1.5 transition-all ${
                      paymentMethod === 'TUNAI'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-500'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Banknote className="w-5 h-5 text-emerald-600" />
                    <span>Tunai (Cash)</span>
                  </button>

                  <button
                    onClick={() => {
                      if (isOfflineMode) return;
                      setPaymentMethod('QRIS');
                      setAmountPaid(totalAmount);
                    }}
                    disabled={isOfflineMode}
                    title={isOfflineMode ? 'QRIS tidak tersedia saat offline' : 'QRIS Statis'}
                    className={`flex flex-col items-center justify-center p-3 rounded-xl border text-xs font-bold gap-1.5 transition-all ${
                      isOfflineMode
                        ? 'opacity-40 grayscale cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                        : paymentMethod === 'QRIS'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-500'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <QrCode className={`w-5 h-5 ${isOfflineMode ? 'text-slate-400' : 'text-teal-600'}`} />
                    <span>QRIS Statis</span>
                  </button>

                  <button
                    onClick={() => {
                      if (isOfflineMode) return;
                      setPaymentMethod('TRANSFER');
                      setAmountPaid(totalAmount);
                    }}
                    disabled={isOfflineMode}
                    title={isOfflineMode ? 'Transfer/Debit tidak tersedia saat offline' : 'Transfer/Debit'}
                    className={`flex flex-col items-center justify-center p-3 rounded-xl border text-xs font-bold gap-1.5 transition-all ${
                      isOfflineMode
                        ? 'opacity-40 grayscale cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                        : paymentMethod === 'TRANSFER'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-500'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <CreditCard className={`w-5 h-5 ${isOfflineMode ? 'text-slate-400' : 'text-blue-600'}`} />
                    <span>Transfer/Debit</span>
                  </button>
                </div>
              </div>

              {/* Cash specific UI */}
              {paymentMethod === 'TUNAI' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Jumlah Uang Diterima
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-sm text-slate-400">
                        Rp
                      </span>
                      <input
                        type="number"
                        min={totalAmount}
                        value={amountPaid || ''}
                        onChange={(e) => setAmountPaid(Number(e.target.value))}
                        className="w-full pl-11 pr-4 py-2.5 text-lg font-bold border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                      />
                    </div>
                  </div>

                  {/* Quick Cash Chips */}
                  <div>
                    <span className="text-[11px] text-slate-500 font-medium block mb-1.5">
                      Pilihan Cepat Uang Pas / Pecahan:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {quickCashOptions.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setAmountPaid(opt)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                            amountPaid === opt
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {opt === totalAmount ? 'Uang Pas' : formatCurrency(opt)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Kembalian Alert */}
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-center">
                    <span className="text-xs font-semibold text-slate-600">Uang Kembalian:</span>
                    <span
                      className={`text-lg font-bold ${
                        amountPaid < totalAmount ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                    >
                      {amountPaid < totalAmount
                        ? `Kurang ${formatCurrency(totalAmount - amountPaid)}`
                        : formatCurrency(changeAmount)}
                    </span>
                  </div>
                </div>
              )}

              {/* QRIS / Transfer details */}
              {paymentMethod === 'QRIS' && !isOfflineMode && (
                <div className="text-center p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-800 px-1">
                    <span className="flex items-center gap-1.5">
                      <QrCode className="w-4 h-4 text-teal-600" />
                      <span>Scan QRIS Kasir Toko</span>
                    </span>
                    <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                      Total: {formatCurrency(totalAmount)}
                    </span>
                  </div>

                  {/* QR Image Box */}
                  <div className="mx-auto bg-white p-3 rounded-2xl border border-slate-200 shadow-xs max-w-[220px] flex flex-col items-center justify-center">
                    {settings.qrisImage ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={settings.qrisImage}
                        alt="QRIS Toko"
                        className="w-full max-h-52 object-contain rounded-lg"
                      />
                    ) : (
                      <div className="py-4 text-center text-slate-400">
                        <QrCode className="w-24 h-24 mx-auto text-slate-300 stroke-[1.2] mb-1" />
                        <p className="text-[11px] text-slate-500 font-medium">
                          Foto QRIS belum di-upload
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Quick Upload or Change QRIS directly from Cashier */}
                  {onSaveSettings && (
                    <div className="pt-0.5">
                      <input
                        type="file"
                        id="quick-qris-upload"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          if (file.size > 3 * 1024 * 1024) {
                            void showAlert({
                              title: 'Ukuran Terlalu Besar',
                              message: 'Ukuran gambar maksimal 3 MB.',
                              variant: 'warning',
                            });
                            return;
                          }
                          const reader = new FileReader();
                          reader.onload = () => {
                            if (typeof reader.result === 'string') {
                              onSaveSettings({ ...settings, qrisImage: reader.result as string });
                            }
                          };
                          reader.readAsDataURL(file);
                        }}
                      />
                      <label
                        htmlFor="quick-qris-upload"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-700 hover:text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 px-3 py-1.5 rounded-xl cursor-pointer transition-all active:scale-95"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{settings.qrisImage ? 'Ganti Foto QRIS' : 'Upload Foto QRIS Toko'}</span>
                      </label>
                    </div>
                  )}

                  <p className="text-[11px] text-slate-500">
                    Mendukung GoPay, OVO, Dana, BCA, Mandiri, ShopeePay
                  </p>
                </div>
              )}

              {paymentMethod === 'TRANSFER' && !isOfflineMode && (
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2 text-xs">
                  <p className="font-semibold text-slate-700">Bank Transfer / EDC Toko:</p>
                  <p className="text-slate-600">BCA: 876-0123-999 a.n Possify Toko</p>
                  <p className="text-slate-600">Mandiri: 137-00-9988-1234</p>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <button
                onClick={() => setIsCheckoutModalOpen(false)}
                className="px-4 py-2.5 border border-slate-300 text-slate-700 rounded-xl font-medium text-sm hover:bg-slate-100"
              >
                Batal
              </button>

              <button
                onClick={handleCompleteTransaction}
                disabled={paymentMethod === 'TUNAI' && amountPaid < totalAmount}
                className="flex-1 flex items-center justify-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-sm shadow-md disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              >
                <Sparkles className="w-4 h-4" />
                <span>Selesaikan & Cetak Struk</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upgrade / Paywall Modal Modul Multi-Tier Pricing & Manajemen Meja (Hanya Owner) */}
      {isOwner && (
        <>
          <UpgradeModal
            isOpen={isUpgradeModalOpen}
            onClose={() => setIsUpgradeModalOpen(false)}
            onUnlock={() => {
              const unlocked = Array.from(
                new Set([...(settings.unlockedFeatures || []), 'multi_tier_pricing'])
              );
              if (onSaveSettings) {
                onSaveSettings({
                  ...settings,
                  enableMultiTierPricing: true,
                  unlockedFeatures: unlocked,
                });
              }
            }}
            settings={settings}
            storeName={settings.storeName}
          />

          <UpgradeModal
            isOpen={isTableUpgradeModalOpen}
            onClose={() => setIsTableUpgradeModalOpen(false)}
            onUnlock={() => {
              const unlocked = Array.from(
                new Set([...(settings.unlockedFeatures || []), 'table_management'])
              );
              if (onSaveSettings) {
                onSaveSettings({ ...settings, unlockedFeatures: unlocked });
              }
            }}
            settings={settings}
            storeName={settings.storeName}
            featureCode="table_management"
            featureTitle="Manajemen Meja & Status Keterisian"
            featureDescription="Pantau denah meja (Kosong, Terisi, Billing), simpan pesanan per meja, dan otomatiskan pembebasan meja secara real-time langsung dari layar kasir."
            featureBenefits={[
              'Denah Meja Visual: Pantau meja Kosong, Terisi, dan Billing langsung dari kasir',
              'Sinkronisasi Otomatis Meja: Terhubung langsung dengan pesanan pelanggan via QR Meja',
              'Auto-Release Meja: Meja otomatis kosong dan siap untuk tamu baru saat pembayaran selesai',
              'Fitur Open Bill / Simpan Pesanan: Simpan pesanan per nomor meja sebelum dibayar',
            ]}
          />
        </>
      )}
    </div>
  );
};
