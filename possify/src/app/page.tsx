'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Sidebar } from '../components/Sidebar';
import { CashierView } from '../components/CashierView';
import { ProductsView } from '../components/ProductsView';
import { IngredientsView } from '../components/IngredientsView';
import { KitchenControlView } from '../components/KitchenControlView';
import { DeliveryOrdersView } from '../components/DeliveryOrdersView';
import { ReservationsView } from '../components/ReservationsView';
import { TableLayoutConfigView } from '../components/TableLayoutConfigView';
import { PromotionsView } from '../components/PromotionsView';
import { QrTableOrderView } from '../components/QrTableOrderView';
import { QrGeneratorView } from '../components/QrGeneratorView';
import { ReportsView } from '../components/ReportsView';
import { FinanceOperationsView } from '../components/FinanceOperationsView';
import { EmployeesView } from '../components/EmployeesView';
import { AddonsMarketplaceView } from '../components/AddonsMarketplaceView';
import { SettingsView } from '../components/SettingsView';
import { AboutAppView } from '../components/AboutAppView';
import { ReceiptPrint } from '../components/ReceiptPrint';
import { ShiftZReportModal } from '../components/ShiftZReportModal';
import { LoginView } from '../components/LoginView';
import { UpgradeModal } from '../components/UpgradeModal';
import { SubscriptionLockScreen } from '../components/SubscriptionLockScreen';
import {
  SUBSCRIPTION_PLANS,
  getSubscriptionPlan,
  SubscriptionPlanOption,
} from '../lib/subscriptionPlans';
import { useDialog } from '../components/DialogProvider';
import {
  Product,
  Transaction,
  StoreSettings,
  AuthUser,
  Ingredient,
  CashierShift,
  CashMovement,
  OperationalExpense,
  RecurringExpense,
} from '../types/pos';
import { initialProducts, initialStoreSettings, initialIngredients } from '../data/initialData';
import {
  getOfflineOpsQueue,
  loadFinanceCache,
  resolveShiftId,
  saveFinanceCache,
  syncOfflineOpsQueue,
} from '../lib/offlineSync';
import { AlertTriangle, Copy, Check, Wifi, WifiOff, RefreshCw } from 'lucide-react';

const VIP_FINANCE_EMAIL = 'kesayanganpapap307@gmail.com';

export default function Home() {
  const { showAlert } = useDialog();
  const [activeTab, setActiveTab] = useState<'pos' | 'products' | 'ingredients' | 'kitchen' | 'delivery' | 'reservations' | 'table_layout' | 'promotions' | 'qr_order' | 'qr_generator' | 'finance' | 'employees' | 'addons' | 'reports' | 'settings' | 'deploy'>('pos');
  const [isClient, setIsClient] = useState(false);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);

  // Core Data States
  const [products, setProducts] = useState<Product[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [shifts, setShifts] = useState<CashierShift[]>([]);
  const [movements, setMovements] = useState<CashMovement[]>([]);
  const [expenses, setExpenses] = useState<OperationalExpense[]>([]);
  const [recurringExpenses, setRecurringExpenses] = useState<RecurringExpense[]>([]);
  const [activeZReportShift, setActiveZReportShift] = useState<CashierShift | null>(null);
  const [settings, setSettings] = useState<StoreSettings>(initialStoreSettings);

  // Cloud Sync & Offline-First State
  const [cloudStatus, setCloudStatus] = useState<'connecting' | 'connected' | 'error' | 'offline'>('connecting');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [expiredAddons, setExpiredAddons] = useState<Array<{ addon_code: string; addon_name: string }>>([]);
  const [addonsInitialViewTab, setAddonsInitialViewTab] = useState<'my_addons' | 'catalog'>('catalog');
  const [subscriptionInfo, setSubscriptionInfo] = useState<{
    status: string;
    expiresAt: string | null;
    daysLeft: number | null;
    isExpired: boolean;
  } | null>(null);
  const [isRenewModalOpen, setIsRenewModalOpen] = useState(false);
  const [isRenewPickerOpen, setIsRenewPickerOpen] = useState(false);
  const [selectedRenewPlan, setSelectedRenewPlan] = useState<SubscriptionPlanOption>(
    SUBSCRIPTION_PLANS[0]
  );

  // PWA (Offline Ready Add-On) State
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isPwaInstalled, setIsPwaInstalled] = useState<boolean>(false);
  const [isPwaUpgradeOpen, setIsPwaUpgradeOpen] = useState<boolean>(false);
  const [isPwaGuideOpen, setIsPwaGuideOpen] = useState<boolean>(false);

  const isPwaUnlocked = Boolean(settings?.unlockedFeatures?.includes('pwa_offline'));

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const checkInstalled =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as any).standalone);
    setIsPwaInstalled(checkInstalled);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    const handleAppInstalled = () => {
      setIsPwaInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  // Daftarkan Service Worker hanya jika add-on pwa_offline sudah aktif
  useEffect(() => {
    if (typeof window === 'undefined' || !isPwaUnlocked) return;
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.warn('Service Worker registration failed:', err);
      });
    }
  }, [isPwaUnlocked]);

  const handleOfflineReadyClick = async () => {
    if (!isPwaUnlocked) {
      setIsPwaUpgradeOpen(true);
      return;
    }

    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsPwaInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }

    setIsPwaGuideOpen(true);
  };

  // Helper Queue Storage Offline
  const getPendingQueue = (): Transaction[] => {
    try {
      const q = localStorage.getItem('centpos_pending_sync_queue');
      return q ? JSON.parse(q) : [];
    } catch {
      return [];
    }
  };

  const savePendingQueue = (queue: Transaction[]) => {
    try {
      localStorage.setItem('centpos_pending_sync_queue', JSON.stringify(queue));
      setPendingSyncCount(queue.length + getOfflineOpsQueue(activeStoreId).length);
    } catch (e) {
      console.error(e);
    }
  };

  // Active Receipt Modal
  const [activeReceipt, setActiveReceipt] = useState<Transaction | null>(null);

  const isSupabasePermissionError = (message?: string) => {
    const lower = (message || '').toLowerCase();
    return (
      lower.includes('permission denied') ||
      lower.includes('row-level security') ||
      lower.includes('42501')
    );
  };

  const grantSqlCode = `-- Jalankan query ini di SQL Editor Supabase Anda:
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated;

DO $$
DECLARE
  tbl TEXT;
  tables TEXT[] := ARRAY[
    'products',
    'transactions',
    'transaction_items',
    'store_settings',
    'users',
    'ingredients',
    'table_orders',
    'kitchen_orders',
    'table_reservations',
    'store_promotions',
    'cashier_shifts',
    'cash_movements',
    'operational_expenses',
    'recurring_expenses',
    'employees',
    'employee_attendances',
    'employee_advances',
    'employee_payrolls'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', 'Allow all for ' || tbl, tbl);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);',
        'Allow all for ' || tbl,
        tbl
      );
    END IF;
  END LOOP;
END $$;`;

  const getStoreId = (user?: AuthUser | null) =>
    user?.store_id || (user?.id && user.id !== 'demo' ? `store-${user.id}` : 'default-store');

  const activeStoreId = getStoreId(currentUser);
  const justUnlockedFeaturesRef = useRef<Set<string>>(new Set());
  const getScopedKey = (base: string, storeId = activeStoreId) => `${base}_${storeId}`;

  const refreshPendingSyncCount = (storeId = activeStoreId) => {
    setPendingSyncCount(getPendingQueue().length + getOfflineOpsQueue(storeId).length);
  };

  const loadFinanceData = async (storeId = activeStoreId) => {
    const cached = loadFinanceCache(storeId);
    if (cached.shifts.length > 0) setShifts(cached.shifts);
    if (cached.movements.length > 0) setMovements(cached.movements);
    if (cached.expenses.length > 0) setExpenses(cached.expenses);

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    try {
      const encoded = encodeURIComponent(storeId);
      const [shiftRes, movRes, recRes, expRes] = await Promise.all([
        fetch(`/api/finance/shifts?storeId=${encoded}`),
        fetch(`/api/finance/movements?storeId=${encoded}`),
        fetch(`/api/finance/recurring?storeId=${encoded}`),
        fetch(`/api/finance/expenses?storeId=${encoded}`),
      ]);
      if (shiftRes.ok) {
        const sData = await shiftRes.json();
        if (Array.isArray(sData?.shifts)) {
          setShifts(sData.shifts);
          saveFinanceCache(storeId, { shifts: sData.shifts });
        }
      }
      if (movRes.ok) {
        const mData = await movRes.json();
        if (Array.isArray(mData?.movements)) {
          setMovements(mData.movements);
          saveFinanceCache(storeId, { movements: mData.movements });
        }
      }
      let autoGenerated = 0;
      if (recRes.ok) {
        const rData = await recRes.json();
        if (Array.isArray(rData?.recurring)) setRecurringExpenses(rData.recurring);
        autoGenerated = Number(rData?.autoGeneratedCount || 0);
      }
      if (autoGenerated > 0) {
        const refreshedExp = await fetch(`/api/finance/expenses?storeId=${encoded}`);
        if (refreshedExp.ok) {
          const eData = await refreshedExp.json();
          if (Array.isArray(eData?.expenses)) {
            setExpenses(eData.expenses);
            saveFinanceCache(storeId, { expenses: eData.expenses });
          }
        }
      } else if (expRes.ok) {
        const eData = await expRes.json();
        if (Array.isArray(eData?.expenses)) {
          setExpenses(eData.expenses);
          saveFinanceCache(storeId, { expenses: eData.expenses });
        }
      }
    } catch (e) {
      console.warn('Could not load finance data:', e);
    }
  };

  // Auto-aktifkan Add-On Operasional Kasir & Keuangan (advanced_reports) & Kelola Karyawan (employee_management) untuk akun VIP tertentu + sinkron ke CMS
  useEffect(() => {
    if (!isClient || !currentUser?.email) return;
    if (currentUser.email.trim().toLowerCase() !== VIP_FINANCE_EMAIL) return;

    const vipAddons = [
      { code: 'advanced_reports', name: 'Laporan Laba Rugi Lanjutan' },
      { code: 'employee_management', name: 'Kelola Karyawan, Absensi & Payroll' },
    ];
    const currentFeatures = settings?.unlockedFeatures || [];
    const missing = vipAddons.filter((a) => !currentFeatures.includes(a.code));

    if (missing.length > 0) {
      const nextUnlocked = Array.from(
        new Set([...currentFeatures, ...vipAddons.map((a) => a.code)])
      );
      const updatedSettings: StoreSettings = {
        ...settings,
        unlockedFeatures: nextUnlocked,
      };
      setSettings(updatedSettings);
      localStorage.setItem(getScopedKey('centpos_settings', activeStoreId), JSON.stringify(updatedSettings));
      fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...updatedSettings, storeId: activeStoreId }),
      }).catch(() => {});
    }

    // Sinkronkan juga ke CentPay CMS agar status add-on tercatat aktif di CMS
    for (const addon of vipAddons) {
      fetch('/api/payment/cms-client-addons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeCode: activeStoreId,
          storeName: settings?.storeName || currentUser.name || activeStoreId,
          ownerEmail: currentUser.email,
          addonCode: addon.code,
          addonName: addon.name,
          billingType: 'permanent',
        }),
      }).catch(() => {});
    }
  }, [isClient, currentUser?.email, activeStoreId, settings?.unlockedFeatures]);

  const loadAndSyncStore = async (user: AuthUser | null) => {
    const storeId = getStoreId(user);
    const prodKey = getScopedKey('centpos_products', storeId);
    const trxKey = getScopedKey('centpos_transactions', storeId);
    const setKey = getScopedKey('centpos_settings', storeId);
    const ingKey = getScopedKey('centpos_ingredients', storeId);
    const subKey = getScopedKey('centpos_subscription', storeId);

    // 1. Load LocalStorage scoped per storeId
    try {
      const savedProducts = localStorage.getItem(prodKey);
      if (savedProducts) {
        setProducts(JSON.parse(savedProducts));
      } else {
        setProducts([]);
        localStorage.setItem(prodKey, JSON.stringify([]));
      }

      const savedTransactions = localStorage.getItem(trxKey);
      if (savedTransactions) {
        setTransactions(JSON.parse(savedTransactions));
      } else {
        setTransactions([]);
        localStorage.setItem(trxKey, JSON.stringify([]));
      }

      const savedSettings = localStorage.getItem(setKey);
      if (savedSettings) {
        const parsedSettings = JSON.parse(savedSettings);
        setSettings({
          ...parsedSettings,
          cashierName: user?.name || user?.display_name || parsedSettings.cashierName,
        });
      } else {
        const freshSettings = {
          ...initialStoreSettings,
          cashierName: user?.name || user?.display_name || initialStoreSettings.cashierName,
        };
        setSettings(freshSettings);
        localStorage.setItem(setKey, JSON.stringify(freshSettings));
      }

      const savedIngredients = localStorage.getItem(ingKey);
      if (savedIngredients) {
        setIngredients(JSON.parse(savedIngredients));
      } else {
        setIngredients([]);
        localStorage.setItem(ingKey, JSON.stringify([]));
      }

      // Muat subscription cache dari localStorage untuk toleransi offline
      const cachedSub = localStorage.getItem(subKey);
      if (cachedSub) {
        const parsedSub = JSON.parse(cachedSub);
        const isLocallyExpired =
          Boolean(parsedSub.isExpired) ||
          (parsedSub.expiresAt && new Date().getTime() > new Date(parsedSub.expiresAt).getTime());
        setSubscriptionInfo({
          ...parsedSub,
          isExpired: isLocallyExpired,
        });
      }
    } catch (e) {
      console.error('Error loading data from localStorage', e);
      setProducts([]);
      setSettings(initialStoreSettings);
      setIngredients([]);
    }

    // 2. Asynchronously sync with Supabase Cloud per storeId
    try {
      const statusRes = await fetch('/api/status');
      const statusData = await statusRes.json();

      if (!statusData.configured) {
        setCloudStatus('offline');
        return;
      }

      if (!statusData.dbConnected) {
        setCloudStatus('error');
        setCloudError(statusData.error || 'Permission denied on database');
        return;
      }

      setCloudStatus('connected');
      setCloudError(null);

      const encodedStore = encodeURIComponent(storeId);
      const [prodRes, trxRes, ingRes, setRes] = await Promise.all([
        fetch(`/api/products?storeId=${encodedStore}`),
        fetch(`/api/transactions?storeId=${encodedStore}`),
        fetch(`/api/ingredients?storeId=${encodedStore}`),
        fetch(`/api/settings?storeId=${encodedStore}`),
      ]);

      if (prodRes.status === 401 || setRes.status === 401) {
        setCurrentUser(null);
        localStorage.removeItem('centpos_user');
        return;
      }

      // Cek apakah ada transaksi offline yang belum terkirim ke cloud
      const pendingQueue = getPendingQueue();
      const hasPendingOfflineTrx = pendingQueue.length > 0;
      const pendingSetKey = getScopedKey('centpos_settings_pending', storeId);
      const hasPendingSettings = localStorage.getItem(pendingSetKey) === 'true';

      if (prodRes.ok) {
        const dbProducts = await prodRes.json();
        if (Array.isArray(dbProducts) && dbProducts.length > 0) {
          // Jangan menimpa stok lokal jika kasir baru saja memotong stok offline yang belum tersinkron
          if (!hasPendingOfflineTrx) {
            setProducts(dbProducts);
            localStorage.setItem(prodKey, JSON.stringify(dbProducts));
          }
        }
      }

      if (trxRes.ok) {
        const dbTransactions = await trxRes.json();
        if (Array.isArray(dbTransactions)) {
          if (!hasPendingOfflineTrx) {
            setTransactions(dbTransactions);
            localStorage.setItem(trxKey, JSON.stringify(dbTransactions));
          }
        }
      }

      if (ingRes.ok) {
        const dbIngredients = await ingRes.json();
        if (Array.isArray(dbIngredients) && dbIngredients.length > 0) {
          if (!hasPendingOfflineTrx) {
            setIngredients(dbIngredients);
            localStorage.setItem(ingKey, JSON.stringify(dbIngredients));
          }
        }
      }

      const dbSettings = setRes.ok ? await setRes.json().catch(() => null) : null;
      let baseSettings = {
        ...initialStoreSettings,
        ...(dbSettings || {}),
        cashierName:
          user?.name ||
          user?.display_name ||
          dbSettings?.cashierName ||
          initialStoreSettings.cashierName,
      };

      // Jika dbSettings kosong atau ada perubahan pengaturan saat offline, gabungkan dengan data lokal
      if (!dbSettings || hasPendingSettings) {
        const localSaved = localStorage.getItem(setKey);
        if (localSaved) {
          try {
            baseSettings = { ...baseSettings, ...JSON.parse(localSaved) };
          } catch {}
        }
      }

      const merged = baseSettings;

      // Rekonsiliasi status add-on & masa aktif toko dari CentPay CMS (selalu dijalankan meskipun dbSettings null)
      try {
        const cmsRes = await fetch(
          `/api/payment/cms-client-addons?storeCode=${encodeURIComponent(storeId)}`,
          { cache: 'no-store' }
        );
        if (cmsRes.ok) {
          const cmsData = await cmsRes.json();
          if (cmsData?.ok && Array.isArray(cmsData.addons)) {
            const isStoreActive = cmsData.client?.is_active !== false;
            const subExpired =
              !isStoreActive || Boolean(cmsData.client?.is_subscription_expired);
            const newSub = {
              status: cmsData.client?.subscription_status || 'trial',
              expiresAt: cmsData.client?.subscription_expires_at || null,
              daysLeft:
                typeof cmsData.client?.subscription_days_left === 'number'
                  ? cmsData.client.subscription_days_left
                  : null,
              isExpired: subExpired,
            };
            setSubscriptionInfo(newSub);
            try {
              localStorage.setItem(subKey, JSON.stringify(newSub));
            } catch {}

            const expiredList = cmsData.addons
              .filter(
                (a: { requires_renewal?: boolean; status?: string }) =>
                  Boolean(a.requires_renewal) || a.status === 'expired'
              )
              .map((a: { addon_code: string; addon_name?: string }) => ({
                addon_code: a.addon_code,
                addon_name: a.addon_name || a.addon_code,
              }));
            setExpiredAddons(expiredList);

            const cmsMap = new Map<string, boolean>(
              cmsData.addons.map((a: { addon_code: string; is_enabled: boolean }) => [
                a.addon_code,
                isStoreActive && Boolean(a.is_enabled),
              ])
            );
            const currentUnlocked: string[] = Array.isArray(merged.unlockedFeatures)
              ? merged.unlockedFeatures
              : [];
            const reconciled = currentUnlocked.filter((code) =>
              justUnlockedFeaturesRef.current.has(code)
                ? true
                : cmsMap.has(code)
                ? Boolean(cmsMap.get(code))
                : true
            );
            cmsMap.forEach((enabled, code) => {
              if (enabled && !reconciled.includes(code)) {
                reconciled.push(code);
              }
            });
            justUnlockedFeaturesRef.current.forEach((code) => {
              if (!reconciled.includes(code)) {
                reconciled.push(code);
              }
            });
            merged.unlockedFeatures = reconciled;
            if (
              cmsMap.has('multi_tier_pricing') ||
              justUnlockedFeaturesRef.current.has('multi_tier_pricing')
            ) {
              merged.enableMultiTierPricing =
                Boolean(cmsMap.get('multi_tier_pricing')) ||
                justUnlockedFeaturesRef.current.has('multi_tier_pricing');
            }
          }
        }
      } catch (cmsErr) {
        console.warn('Gagal rekonsiliasi add-on dari CentPay CMS:', cmsErr);
      }

      if (justUnlockedFeaturesRef.current.size > 0) {
        merged.unlockedFeatures = Array.from(
          new Set([
            ...(Array.isArray(merged.unlockedFeatures) ? merged.unlockedFeatures : []),
            ...Array.from(justUnlockedFeaturesRef.current),
          ])
        );
        if (justUnlockedFeaturesRef.current.has('multi_tier_pricing')) {
          merged.enableMultiTierPricing = true;
        }
      }

      if (dbSettings || localStorage.getItem(setKey)) {
        setSettings(merged);
        localStorage.setItem(setKey, JSON.stringify(merged));
      }

      void loadFinanceData(storeId);
    } catch (err: any) {
      console.warn('Cloud sync error, falling back to local storage:', err);
      setCloudStatus('offline');
    }
  };

  // Auto-unlock add-on jika kembali dari redirect Midtrans (?addon_feature=...&transaction_status=settlement)
  useEffect(() => {
    if (typeof window === 'undefined' || !isClient) return;
    const params = new URLSearchParams(window.location.search);
    const trxStatus = params.get('transaction_status');
    const statusCode = params.get('status_code');
    const orderId = params.get('order_id') || '';
    const batchFeaturesRaw = params.get('addon_features') || '';
    const batchFeatures = batchFeaturesRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    let featureCode = params.get('addon_feature') || '';

    if (
      !featureCode &&
      batchFeatures.length === 0 &&
      (orderId.startsWith('POSSIFY-') || orderId.startsWith('CENTPOS-'))
    ) {
      if (orderId.includes('CUSTOM_CATEG')) featureCode = 'custom_categories';
      else if (orderId.includes('RAW_MATERIAL')) featureCode = 'raw_material_management';
      else if (orderId.includes('PWA_OFFLINE')) featureCode = 'pwa_offline';
      else if (orderId.includes('QR_TABLE')) featureCode = 'qr_table_order';
      else if (orderId.includes('QR_SELF_ORDE')) featureCode = 'qr_self_order';
      else if (orderId.includes('MULTI_USER')) featureCode = 'multi_user';
      else if (orderId.includes('POSSIFY_3MON') || orderId.includes('CENTPOS_3MON')) featureCode = 'possify_3month_plan';
      else if (orderId.includes('POSSIFY_6MON') || orderId.includes('CENTPOS_6MON')) featureCode = 'possify_6month_plan';
      else if (orderId.includes('POSSIFY_YEAR') || orderId.includes('CENTPOS_YEAR')) featureCode = 'possify_yearly_plan';
      else if (orderId.includes('POSSIFY_MONT') || orderId.includes('CENTPOS_MONT') || orderId.includes('MONTHLY_PLAN')) featureCode = 'possify_monthly_plan';
      else if (orderId.includes('MULTI_TIER') || orderId.includes('TIER')) featureCode = 'multi_tier_pricing';
      else if (orderId.includes('TABLE_MANAGE') || orderId.includes('TABLE_MGMT') || orderId.includes('MEJA')) featureCode = 'table_management';
      else if (orderId.includes('KITCHEN_DISP') || orderId.includes('KITCHEN') || orderId.includes('KDS')) featureCode = 'kitchen_display';
      else if (orderId.includes('HOME_DELIVER') || orderId.includes('DELIVERY')) featureCode = 'home_delivery';
      else if (orderId.includes('TABLE_RESERV') || orderId.includes('RESERV')) featureCode = 'table_reservation';
      else if (orderId.includes('TABLE_LAYOUT') || orderId.includes('KELOLA_MEJA')) featureCode = 'table_layout_config';
      else if (orderId.includes('PROMO_CAMPAI') || orderId.includes('PROMO')) featureCode = 'promo_campaigns';
      else if (orderId.includes('ADVANCED_REP') || orderId.includes('FINANCE')) featureCode = 'advanced_reports';
      else if (orderId.includes('EMPLOYEE_MAN')) featureCode = 'employee_management';
    }

    const isPaid =
      trxStatus === 'settlement' ||
      trxStatus === 'capture' ||
      statusCode === '200';

    const unlockedFromRedirect =
      batchFeatures.length > 0
        ? batchFeatures
        : featureCode
        ? [featureCode]
        : [];

    if (unlockedFromRedirect.length > 0 && isPaid) {
      unlockedFromRedirect.forEach((code) => justUnlockedFeaturesRef.current.add(code));
      setSettings((prev) => {
        const unlocked = Array.from(
          new Set([...(prev.unlockedFeatures || []), ...unlockedFromRedirect])
        );
        const updated: StoreSettings = {
          ...prev,
          enableMultiTierPricing: unlockedFromRedirect.includes('multi_tier_pricing')
            ? true
            : prev.enableMultiTierPricing,
          unlockedFeatures: unlocked,
        };
        try {
          localStorage.setItem(getScopedKey('centpos_settings', activeStoreId), JSON.stringify(updated));
          fetch('/api/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...updated, storeId: activeStoreId }),
          }).catch(() => {});
          fetch('/api/payment/cms-client-addons', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              storeCode: activeStoreId,
              storeName: updated.storeName || 'Possify Store',
              ownerEmail: currentUser?.email || '',
              addons: unlockedFromRedirect.map((code) => ({
                addonCode: code,
                addonName: code,
                billingType: 'monthly',
              })),
            }),
          }).catch(() => {});
        } catch (e) {
          console.error(e);
        }
        return updated;
      });
      setSyncNotice(
        `Pembayaran berhasil! Modul add-on "${unlockedFromRedirect.join(', ')}" telah aktif.`
      );
      const matchedSubPlan = unlockedFromRedirect
        .map((c) => getSubscriptionPlan(c))
        .find(Boolean);
      if (matchedSubPlan) {
        setSubscriptionInfo((prev) =>
          prev
            ? {
                ...prev,
                status: 'active',
                isExpired: false,
                daysLeft: (prev.daysLeft ?? 0) + matchedSubPlan.days,
              }
            : null
        );
      }
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [isClient, activeStoreId]);

  // Auto-refresh status masa aktif saat tab/aplikasi HP kembali aktif
  useEffect(() => {
    if (!isClient || !currentUser || typeof window === 'undefined') return;
    let lastCheckedAt = 0;

    const syncSubscriptionOnResume = async () => {
      if (!navigator.onLine) return;
      const now = Date.now();
      if (now - lastCheckedAt < 15000) return;
      lastCheckedAt = now;

      try {
        const cmsRes = await fetch(
          `/api/payment/cms-client-addons?storeCode=${encodeURIComponent(activeStoreId)}`,
          { cache: 'no-store' }
        );
        if (!cmsRes.ok) return;
        const cmsData = await cmsRes.json();
        if (cmsData?.ok && cmsData.client) {
          const isStoreActive = cmsData.client.is_active !== false;
          const nextSub = {
            status: cmsData.client.subscription_status || 'trial',
            expiresAt: cmsData.client.subscription_expires_at || null,
            daysLeft:
              typeof cmsData.client.subscription_days_left === 'number'
                ? cmsData.client.subscription_days_left
                : null,
            isExpired: !isStoreActive || Boolean(cmsData.client.is_subscription_expired),
          };
          setSubscriptionInfo(nextSub);
          try {
            localStorage.setItem(
              getScopedKey('centpos_subscription', activeStoreId),
              JSON.stringify(nextSub)
            );
          } catch {}
        }
      } catch {
        // ignore transient resume check error
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncSubscriptionOnResume();
      }
    };

    window.addEventListener('focus', syncSubscriptionOnResume);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('focus', syncSubscriptionOnResume);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isClient, currentUser, activeStoreId]);

  const syncPendingRef = useRef<(() => Promise<void>) | null>(null);

  // 1. Initial Load & Cloud Sync
  useEffect(() => {
    setIsClient(true);
    let parsedUser: AuthUser | null = null;
    try {
      const savedUser = localStorage.getItem('centpos_user');
      if (savedUser) {
        parsedUser = JSON.parse(savedUser);
        setCurrentUser(parsedUser);
      }
    } catch (e) {
      console.error('Error reading user from localStorage', e);
    }

    loadAndSyncStore(parsedUser);

    // 3. Online/Offline Reconnect Listener & Auto-Sync
    if (typeof window !== 'undefined') {
      setIsOnline(navigator.onLine);
      const queue = getPendingQueue();
      const initialStoreId = getStoreId(parsedUser);
      setPendingSyncCount(queue.length + getOfflineOpsQueue(initialStoreId).length);

      const handleOnline = () => {
        setIsOnline(true);
        setCloudStatus('connected');
        setSyncNotice('Koneksi internet terhubung kembali! Menyinkronkan data...');
        // Auto-sync immediately upon reconnecting
        void syncPendingRef.current?.();
      };

      const handleOffline = () => {
        setIsOnline(false);
        setCloudStatus('offline');
        setSyncNotice('Koneksi internet terputus. Beralih ke Mode Offline (Data transaksi tetap tersimpan aman di perangkat).');
      };

      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);

      // Periodic check every 25 seconds if online and there are pending items
      const autoSyncInterval = setInterval(() => {
        if (navigator.onLine && getPendingQueue().length > 0) {
          void syncPendingRef.current?.();
        }
      }, 25000);

      return () => {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
        clearInterval(autoSyncInterval);
      };
    }
  }, []);

  // Heartbeat ke cloud agar QR Meja dapat mendeteksi bahwa kasir toko sedang aktif online
  useEffect(() => {
    if (!currentUser || cloudStatus === 'offline') return;

    const sendHeartbeat = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      try {
        await fetch('/api/heartbeat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ storeId: activeStoreId }),
        });
      } catch {
        // silent fail saat jaringan bermasalah
      }
    };

    sendHeartbeat();
    const heartbeatTimer = setInterval(sendHeartbeat, 30000);
    return () => clearInterval(heartbeatTimer);
  }, [currentUser, cloudStatus, activeStoreId]);

  // Sync Pending Transactions, Offline Finance/Employee Ops & Updated Offline Stock to Supabase
  const syncPendingTransactionsInternal = async () => {
    const queue = getPendingQueue();
    const offlineOps = getOfflineOpsQueue(activeStoreId);
    const pendingSetKey = getScopedKey('centpos_settings_pending');
    const hasPendingSettings = localStorage.getItem(pendingSetKey) === 'true';

    if (queue.length === 0 && offlineOps.length === 0 && !hasPendingSettings) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncNotice('Tidak dapat menyinkronkan: perangkat sedang offline.');
      return;
    }

    setIsSyncing(true);
    // 1. Sinkronkan antrean Shift, Kas, Biaya, & Absensi lebih dulu (FIFO) agar local-shift-* terpetakan ke UUID asli
    const opsResult = await syncOfflineOpsQueue(activeStoreId);

    let successCount = 0;
    const remaining: Transaction[] = [];

    for (const trx of queue) {
      try {
        const resolvedShiftId = resolveShiftId(activeStoreId, trx.shiftId);
        const res = await fetch('/api/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...trx,
            ...(resolvedShiftId ? { shiftId: resolvedShiftId } : {}),
            storeId: activeStoreId,
          }),
        });

        if (res.ok) {
          successCount++;
        } else {
          remaining.push(trx);
        }
      } catch (err) {
        remaining.push(trx);
      }
    }

    savePendingQueue(remaining);
    refreshPendingSyncCount(activeStoreId);
    if (opsResult.syncedCount > 0) {
      void loadFinanceData(activeStoreId);
    }

    // Sinkronkan stok produk & bahan baku lokal terakhir ke Supabase Cloud
    // agar pemotongan stok saat kasir offline tidak ter-reset
    if (successCount > 0) {
      try {
        const currentProducts =
          products.length > 0
            ? products
            : JSON.parse(localStorage.getItem(getScopedKey('centpos_products')) || '[]');
        for (const prod of currentProducts) {
          fetch('/api/products', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...prod, storeId: activeStoreId }),
          }).catch(() => {});
        }

        const currentIngredients =
          ingredients.length > 0
            ? ingredients
            : JSON.parse(localStorage.getItem(getScopedKey('centpos_ingredients')) || '[]');
        for (const ing of currentIngredients) {
          fetch('/api/ingredients', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...ing, storeId: activeStoreId }),
          }).catch(() => {});
        }
      } catch (e) {
        console.warn('Gagal sinkronisasi stok ke cloud:', e);
      }
    }

    // Jika ada pengaturan yang diubah saat offline, sinkronkan ke Supabase
    if (hasPendingSettings) {
      try {
        const localSettings = localStorage.getItem(getScopedKey('centpos_settings'));
        if (localSettings) {
          const parsed = JSON.parse(localSettings);
          const res = await fetch('/api/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...parsed, storeId: activeStoreId }),
          });
          if (res.ok) {
            localStorage.removeItem(pendingSetKey);
          }
        }
      } catch (e) {
        console.warn('Gagal sinkronisasi settings ke cloud:', e);
      }
    }

    setIsSyncing(false);

    if (successCount > 0) {
      setSyncNotice(`✅ Sukses menyinkronkan ${successCount} transaksi offline dan stok ke Supabase Cloud!`);
      setTimeout(() => setSyncNotice(null), 6000);
    }
  };

  useEffect(() => {
    syncPendingRef.current = syncPendingTransactionsInternal;
  });

  const handleManualSync = () => {
    syncPendingTransactionsInternal();
  };

  // Save to localStorage (scoped per storeId)
  const saveProductsLocally = (newProducts: Product[]) => {
    setProducts(newProducts);
    try {
      localStorage.setItem(getScopedKey('centpos_products'), JSON.stringify(newProducts));
    } catch (e) {
      console.error(e);
    }
  };

  const saveTransactionsLocally = (newTransactions: Transaction[]) => {
    setTransactions(newTransactions);
    try {
      localStorage.setItem(getScopedKey('centpos_transactions'), JSON.stringify(newTransactions));
    } catch (e) {
      console.error(e);
    }
  };

  const saveSettingsLocally = async (newSettings: StoreSettings) => {
    setSettings(newSettings);
    const setKey = getScopedKey('centpos_settings');
    const pendingKey = getScopedKey('centpos_settings_pending');
    try {
      localStorage.setItem(setKey, JSON.stringify(newSettings));
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...newSettings, storeId: activeStoreId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        localStorage.removeItem(pendingKey);
        return { ok: true, data };
      } else {
        localStorage.setItem(pendingKey, 'true');
        return { ok: false, data, error: data?.error || 'Gagal menyimpan pengaturan.' };
      }
    } catch (err: any) {
      localStorage.setItem(pendingKey, 'true');
      return { ok: false, error: err?.message || 'Gagal menghubungi server.' };
    }
  };

  const saveIngredientsLocally = (newIngredients: Ingredient[]) => {
    setIngredients(newIngredients);
    try {
      localStorage.setItem(getScopedKey('centpos_ingredients'), JSON.stringify(newIngredients));
    } catch (e) {
      console.error(e);
    }
  };

  const handleAddIngredient = async (ing: Omit<Ingredient, 'id'>) => {
    const tempId = `ing-${Date.now()}`;
    const created: Ingredient = { ...ing, id: tempId };
    saveIngredientsLocally([...ingredients, created]);

    try {
      const res = await fetch('/api/ingredients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...created, storeId: activeStoreId }),
      });
      if (res.ok) {
        const saved = await res.json();
        if (saved?.id) {
          setIngredients((prev) => {
            const synced = prev.map((i) => (i.id === tempId ? saved : i));
            localStorage.setItem(getScopedKey('centpos_ingredients'), JSON.stringify(synced));
            return synced;
          });
        }
      }
    } catch (e) {
      console.warn('Could not sync ingredient to cloud:', e);
    }
  };

  const handleUpdateIngredient = async (ing: Ingredient) => {
    saveIngredientsLocally(ingredients.map((i) => (i.id === ing.id ? ing : i)));
    try {
      await fetch('/api/ingredients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...ing, storeId: activeStoreId }),
      });
    } catch (e) {
      console.warn('Could not sync updated ingredient to cloud:', e);
    }
  };

  const handleDeleteIngredient = async (id: string) => {
    saveIngredientsLocally(ingredients.filter((i) => i.id !== id));
    try {
      await fetch(`/api/ingredients?id=${encodeURIComponent(id)}&storeId=${encodeURIComponent(activeStoreId)}`, {
        method: 'DELETE',
      });
    } catch (e) {
      console.warn('Could not delete ingredient in cloud:', e);
    }
  };

  // Stock deduction (supports retail stock & recipe ingredients)
  const handleUpdateProductStock = async (productId: string, quantityDeducted: number) => {
    let targetProduct: Product | undefined;
    const currentProduct = products.find((p) => p.id === productId);

    if (
      currentProduct?.itemType === 'recipe' &&
      currentProduct.recipe &&
      currentProduct.recipe.length > 0
    ) {
      // Potong stok bahan baku dapur sesuai resep
      setIngredients((prevIngs) => {
        const updatedIngs = prevIngs.map((ing) => {
          const recipeMatch = currentProduct.recipe?.find(
            (r) => r.ingredientId === ing.id
          );
          if (recipeMatch && recipeMatch.amount > 0) {
            const used = quantityDeducted * recipeMatch.amount;
            const nextStock = Math.max(0, Number((ing.stock - used).toFixed(3)));
            return { ...ing, stock: nextStock, updatedAt: new Date().toISOString() };
          }
          return ing;
        });
        try {
          localStorage.setItem(getScopedKey('centpos_ingredients'), JSON.stringify(updatedIngs));
        } catch (e) {
          console.error(e);
        }
        updatedIngs.forEach((ing) => {
          const matched = currentProduct.recipe?.find((r) => r.ingredientId === ing.id);
          if (matched && matched.amount > 0) {
            fetch('/api/ingredients', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ...ing, storeId: activeStoreId }),
            }).catch(() => {});
          }
        });
        return updatedIngs;
      });
      return;
    }

    setProducts((prev) => {
      const updated = prev.map((p) => {
        if (p.id === productId) {
          const newStock = Math.max(0, p.stock - quantityDeducted);
          targetProduct = { ...p, stock: newStock };
          return targetProduct;
        }
        return p;
      });
      try {
        localStorage.setItem(getScopedKey('centpos_products'), JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      return updated;
    });

    // Sync updated stock to Supabase
    if (targetProduct) {
      try {
        await fetch('/api/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...targetProduct, storeId: activeStoreId }),
        });
      } catch (e) {
        console.warn('Could not sync stock deduction to cloud:', e);
      }
    }
  };

  // Quick add stock
  const handleQuickAddStock = async (productId: string, amount: number) => {
    let targetProduct: Product | undefined;

    setProducts((prev) => {
      const updated = prev.map((p) => {
        if (p.id === productId) {
          targetProduct = { ...p, stock: p.stock + amount };
          return targetProduct;
        }
        return p;
      });
      try {
        localStorage.setItem(getScopedKey('centpos_products'), JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      return updated;
    });

    if (targetProduct) {
      try {
        await fetch('/api/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...targetProduct, storeId: activeStoreId }),
        });
      } catch (e) {
        console.warn('Could not sync quick stock to cloud:', e);
      }
    }
  };

  // Login & Logout Handlers
  const handleLogin = (user: AuthUser) => {
    setCurrentUser(user);
    localStorage.setItem('centpos_user', JSON.stringify(user));
    loadAndSyncStore(user);
  };

  const handleLogout = () => {
    setCurrentUser(null);
    localStorage.removeItem('centpos_user');
    fetch('/api/auth/session', { method: 'DELETE' }).catch(() => {});
  };

  // Save transaction
  const handleSaveTransaction = async (transaction: Transaction) => {
    const trxWithCashier = {
      ...transaction,
      cashierName: currentUser?.name || settings.cashierName,
    };
    const updated = [trxWithCashier, ...transactions];
    saveTransactionsLocally(updated);

    // Cek jika sedang offline: simpan ke antrean offline
    const isCurrentlyOffline = typeof navigator !== 'undefined' && !navigator.onLine;
    if (isCurrentlyOffline) {
      const queue = getPendingQueue();
      const newQueue = [...queue, trxWithCashier];
      savePendingQueue(newQueue);
      setSyncNotice(`Transaksi ${trxWithCashier.invoiceNumber} disimpan offline (${newQueue.length} transaksi dalam antrean sinkronisasi).`);
      return;
    }

    // Jika online, kirim ke Supabase via /api/transactions
    try {
      const res = await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...trxWithCashier, storeId: activeStoreId }),
      });

      if (!res.ok) {
        throw new Error('Supabase responded with non-OK');
      }
    } catch (e) {
      console.warn('Gagal sinkron langsung ke cloud, memasukkan ke antrean offline:', e);
      const queue = getPendingQueue();
      const newQueue = [...queue, trxWithCashier];
      savePendingQueue(newQueue);
      setSyncNotice(`Koneksi terganggu: Transaksi disimpan di antrean offline (${newQueue.length} tertunda).`);
    }
  };

  // Add Product (with Cloud Sync)
  const handleAddProduct = async (product: Product) => {
    // 1. Optimistic local update
    const updated = [product, ...products];
    saveProductsLocally(updated);

    // 2. Sync to Supabase via server API
    try {
      const res = await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...product, storeId: activeStoreId }),
      });

      if (res.ok) {
        const savedData = await res.json();
        // Replace temporary local ID with Supabase UUID
        if (savedData?.id) {
          setProducts((prev) => {
            const synced = prev.map((p) =>
              p.id === product.id ? { ...p, id: savedData.id } : p
            );
            localStorage.setItem(getScopedKey('centpos_products'), JSON.stringify(synced));
            return synced;
          });
        }
      } else {
        const errorData = await res.json();
        console.error('Supabase error saving product:', errorData);
        if (isSupabasePermissionError(errorData?.error)) {
          setCloudStatus('error');
          setCloudError(errorData.error);
        }
      }
    } catch (e) {
      console.warn('Could not sync product to cloud:', e);
    }
  };

  // Update Product (with Cloud Sync)
  const handleUpdateProduct = async (product: Product) => {
    const updated = products.map((p) => (p.id === product.id ? product : p));
    saveProductsLocally(updated);

    try {
      const res = await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...product, storeId: activeStoreId }),
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => null);
        console.error('Supabase error updating product:', errorData);
        if (isSupabasePermissionError(errorData?.error)) {
          setCloudStatus('error');
          setCloudError(errorData.error);
        }
      }
    } catch (e) {
      console.warn('Could not sync updated product to cloud:', e);
    }
  };

  // Delete Product (with Cloud Sync)
  const handleDeleteProduct = async (id: string) => {
    const updated = products.filter((p) => p.id !== id);
    saveProductsLocally(updated);

    try {
      await fetch(`/api/products?id=${encodeURIComponent(id)}&storeId=${encodeURIComponent(activeStoreId)}`, {
        method: 'DELETE',
      });
    } catch (e) {
      console.warn('Could not sync deleted product to cloud:', e);
    }
  };

  // Reset data
  const handleResetData = () => {
    saveProductsLocally(initialProducts);
    saveTransactionsLocally([]);
    saveSettingsLocally(initialStoreSettings);
    void showAlert({
      title: 'Reset Berhasil',
      message: 'Data toko dan transaksi berhasil di-reset ke pengaturan awal.',
      variant: 'success',
    });
  };

  const copyGrantSql = () => {
    navigator.clipboard.writeText(grantSqlCode);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2500);
  };

  if (!isClient) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-600 flex items-center justify-center text-white font-bold text-xl animate-pulse">
            CP
          </div>
          <span className="text-sm font-semibold text-slate-600">Memuat Possify...</span>
        </div>
      </div>
    );
  }

  // Jika belum login, tampilkan layar Login
  if (!currentUser) {
    return <LoginView settings={settings} onLogin={handleLogin} />;
  }

  const refreshSubscriptionStatus = async () => {
    try {
      const cmsRes = await fetch(
        `/api/payment/cms-client-addons?storeCode=${encodeURIComponent(activeStoreId)}`,
        { cache: 'no-store' }
      );
      if (cmsRes.ok) {
        const cmsData = await cmsRes.json();
        if (cmsData?.ok && cmsData.client) {
          const isStoreActive = cmsData.client.is_active !== false;
          setSubscriptionInfo({
            status: cmsData.client.subscription_status || 'trial',
            expiresAt: cmsData.client.subscription_expires_at || null,
            daysLeft:
              typeof cmsData.client.subscription_days_left === 'number'
                ? cmsData.client.subscription_days_left
                : null,
            isExpired: !isStoreActive || Boolean(cmsData.client.is_subscription_expired),
          });
        }
      }
    } catch {
      // ignore refresh error
    }
  };

  if (subscriptionInfo?.isExpired) {
    return (
      <SubscriptionLockScreen
        currentUser={currentUser}
        settings={settings}
        expiresAt={subscriptionInfo.expiresAt}
        onRenewed={() => {
          setSubscriptionInfo((prev) =>
            prev ? { ...prev, status: 'active', isExpired: false, daysLeft: 30 } : null
          );
          setSyncNotice('Masa aktif Possify berhasil diperpanjang 1 bulan!');
        }}
        onRefreshStatus={refreshSubscriptionStatus}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <div
      className={`min-h-[100dvh] flex flex-col lg:flex-row bg-slate-100 w-full max-w-full overflow-x-clip ${
        activeTab === 'pos' ? 'lg:h-[100dvh] lg:overflow-hidden' : ''
      }`}
    >
      {/* Left Sidebar (Desktop Fixed + Mobile Slide-out Drawer) */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        cartCount={0}
        settings={settings}
        cloudStatus={cloudStatus}
        currentUser={currentUser}
        onLogout={handleLogout}
        isOnline={isOnline}
        pendingSyncCount={pendingSyncCount}
        isSyncing={isSyncing}
        onManualSync={handleManualSync}
        isPwaInstalled={isPwaInstalled}
        onOfflineReadyClick={handleOfflineReadyClick}
      />

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 w-full max-w-full overflow-x-hidden ${
          activeTab === 'pos' ? 'lg:min-h-0 lg:h-full' : ''
        }`}
      >
        {/* Offline Alert / Sync Notice Banner */}
        {syncNotice && (
          <div className="bg-emerald-600 text-white px-4 py-2.5 text-xs font-semibold flex items-center justify-between shadow-sm animate-fadeIn">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-white animate-ping shrink-0" />
              <span className="truncate">{syncNotice}</span>
            </div>
            <button
              onClick={() => setSyncNotice(null)}
              className="px-2 py-0.5 text-emerald-100 hover:text-white hover:bg-emerald-700 rounded-md transition-colors text-xs shrink-0 ml-2"
            >
              ✕
            </button>
          </div>
        )}

        {/* Banner Pengingat Add-On Bulanan Expired */}
        {expiredAddons.length > 0 && currentUser?.role !== 'cashier' && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="leading-snug">
                <b>Masa aktif Add-On berakhir:</b>{' '}
                {expiredAddons.map((a) => a.addon_name).join(', ')}. Fitur tersebut telah dikunci kembali — silakan perpanjang melalui menu terkait.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setAddonsInitialViewTab('my_addons');
                  setActiveTab('addons');
                }}
                className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-[11px] transition-colors"
              >
                Perpanjang Sekarang
              </button>
              <button
                type="button"
                onClick={() => setExpiredAddons([])}
                className="px-2 py-0.5 text-amber-700 hover:bg-amber-100 rounded-md transition-colors text-xs"
                title="Tutup pengingat"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* Banner Pengingat Free Trial / Masa Aktif <= 7 Hari */}
        {subscriptionInfo &&
          !subscriptionInfo.isExpired &&
          subscriptionInfo.daysLeft !== null &&
          subscriptionInfo.daysLeft <= 7 &&
          currentUser?.role !== 'cashier' && (
            <div className="bg-indigo-50 border-b border-indigo-200 text-indigo-950 px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-indigo-600 shrink-0" />
                <span className="leading-snug">
                  <b>
                    {subscriptionInfo.status === 'trial'
                      ? 'Masa Percobaan (Free Trial)'
                      : 'Masa Aktif Langganan'}
                  </b>{' '}
                  tersisa <b>{subscriptionInfo.daysLeft} hari</b> lagi. Perpanjang 1 bulan berikutnya agar operasional kasir tetap berjalan.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsRenewPickerOpen(true)}
                className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold text-[11px] shrink-0 transition-colors"
              >
                Perpanjang Masa Aktif
              </button>
            </div>
          )}

        {/* Offline Mode Indicator Banner (Ketika Benar-Benar Putus Internet) */}
        {!isOnline && (
          <div className="bg-amber-500 text-slate-950 px-4 py-2 text-xs font-bold flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1.5 border-b border-amber-600 shadow-sm">
            <div className="flex items-center gap-2 min-w-0">
              <WifiOff className="w-4 h-4 shrink-0 text-slate-950" />
              <span className="leading-tight">
                Mode Offline: Transaksi kasir tetap tersimpan aman di HP ({pendingSyncCount} antrean).
              </span>
            </div>
            <span className="px-2 py-0.5 bg-slate-900 text-white rounded text-[10px] font-mono shrink-0">
              Auto-sync saat online
            </span>
          </div>
        )}

        {/* Cloud Status Alert Banner (if Supabase permissions are missing) */}
        {cloudStatus === 'error' && (
          <div className="bg-amber-500 text-slate-950 px-4 py-3 border-b border-amber-600 shadow-sm">
            <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 shrink-0 text-slate-950" />
                <div className="min-w-0">
                  <span className="font-bold">Izin Database Supabase Diperlukan:</span>{' '}
                  <span className="break-words">Supabase menolak akses tulis karena tabel belum diberi hak akses GRANT.</span>
                </div>
              </div>

              <button
                onClick={copyGrantSql}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white rounded-lg font-bold hover:bg-slate-800 transition-colors shrink-0"
              >
                {copiedSql ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>SQL Izin Tersalin!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin SQL Perbaikan Izin</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Main Views */}
        <main
          className={`flex-1 flex flex-col min-w-0 w-full max-w-full overflow-x-hidden ${
            activeTab === 'pos' ? 'lg:min-h-0 lg:overflow-hidden' : ''
          }`}
        >
          {activeTab === 'pos' && (
            <CashierView
              products={products}
              ingredients={ingredients}
              onUpdateProductStock={handleUpdateProductStock}
              onSaveTransaction={handleSaveTransaction}
              settings={settings}
              onSaveSettings={saveSettingsLocally}
              storeId={activeStoreId}
              activeShift={shifts.find((s) => s.status === 'OPEN') || null}
              onOpenFinanceTab={() => setActiveTab('finance')}
              onOpenReceipt={(trx) => setActiveReceipt(trx)}
              isOffline={
                cloudStatus === 'offline' ||
                (typeof navigator !== 'undefined' && !navigator.onLine)
              }
              isOwner={currentUser?.role !== 'cashier'}
            />
          )}

          {activeTab === 'products' && (
            <ProductsView
              products={products}
              ingredients={ingredients}
              onAddProduct={handleAddProduct}
              onUpdateProduct={handleUpdateProduct}
              onDeleteProduct={handleDeleteProduct}
              settings={settings}
              onSaveSettings={saveSettingsLocally}
              isOffline={
                cloudStatus === 'offline' ||
                (typeof navigator !== 'undefined' && !navigator.onLine)
              }
              isOwner={currentUser?.role !== 'cashier'}
            />
          )}

          {activeTab === 'ingredients' && (
            <IngredientsView
              ingredients={ingredients}
              onAddIngredient={handleAddIngredient}
              onUpdateIngredient={handleUpdateIngredient}
              onDeleteIngredient={handleDeleteIngredient}
              settings={settings}
              onSaveSettings={saveSettingsLocally}
              isOffline={
                cloudStatus === 'offline' ||
                (typeof navigator !== 'undefined' && !navigator.onLine)
              }
            />
          )}

          {activeTab === 'kitchen' && (
            <KitchenControlView
              settings={settings}
              onSaveSettings={saveSettingsLocally}
              storeId={activeStoreId}
            />
          )}

          {activeTab === 'delivery' && (
            <DeliveryOrdersView
              settings={settings}
              onSaveSettings={saveSettingsLocally}
              storeId={activeStoreId}
              currentUser={currentUser}
              isOffline={
                cloudStatus === 'offline' ||
                (typeof navigator !== 'undefined' && !navigator.onLine)
              }
            />
          )}

          {activeTab === 'reservations' && (
            <ReservationsView
              settings={settings}
              onSaveSettings={saveSettingsLocally}
              storeId={activeStoreId}
              currentUser={currentUser}
              isOffline={
                cloudStatus === 'offline' ||
                (typeof navigator !== 'undefined' && !navigator.onLine)
              }
            />
          )}

          {activeTab === 'table_layout' && currentUser?.role !== 'cashier' && (
            <TableLayoutConfigView
              settings={settings}
              onSaveSettings={saveSettingsLocally}
              storeId={activeStoreId}
              isOffline={
                cloudStatus === 'offline' ||
                (typeof navigator !== 'undefined' && !navigator.onLine)
              }
            />
          )}

          {activeTab === 'promotions' && currentUser?.role !== 'cashier' && (
            <PromotionsView
              products={products}
              settings={settings}
              onSaveSettings={saveSettingsLocally}
              storeId={activeStoreId}
              isOffline={
                cloudStatus === 'offline' ||
                (typeof navigator !== 'undefined' && !navigator.onLine)
              }
            />
          )}

          {activeTab === 'qr_order' && currentUser?.role !== 'cashier' && (
            <QrTableOrderView
              settings={settings}
              onSaveSettings={saveSettingsLocally}
              storeId={activeStoreId}
            />
          )}

          {activeTab === 'qr_generator' && currentUser?.role !== 'cashier' && (
            <QrGeneratorView
              settings={settings}
              onSaveSettings={saveSettingsLocally}
              storeId={activeStoreId}
            />
          )}

          {activeTab === 'finance' && (
            <FinanceOperationsView
              storeId={activeStoreId}
              currentUser={currentUser}
              settings={settings}
              onSaveSettings={saveSettingsLocally}
              products={products}
              ingredients={ingredients}
              transactions={transactions}
              shifts={shifts}
              movements={movements}
              expenses={expenses}
              recurringExpenses={recurringExpenses}
              onRefreshFinance={() => loadFinanceData(activeStoreId)}
              onLocalFinanceMutate={(next) => {
                if (next.shifts) setShifts(next.shifts);
                if (next.movements) setMovements(next.movements);
                if (next.expenses) setExpenses(next.expenses);
              }}
              onOfflineQueueChange={() => refreshPendingSyncCount(activeStoreId)}
              onOpenShiftSuccess={() => setActiveTab('pos')}
              onCloseShiftSuccess={(closedShift) => {
                setActiveZReportShift(closedShift);
                setActiveTab('pos');
              }}
            />
          )}

          {activeTab === 'employees' && (
            <EmployeesView
              storeId={activeStoreId}
              currentUser={currentUser}
              settings={settings}
              onSaveSettings={saveSettingsLocally}
              onOfflineQueueChange={() => refreshPendingSyncCount(activeStoreId)}
            />
          )}

          {activeTab === 'addons' && currentUser?.role !== 'cashier' && (
            <AddonsMarketplaceView
              settings={settings}
              onSaveSettings={saveSettingsLocally}
              onNavigateTab={(tab) => setActiveTab(tab)}
              storeId={activeStoreId}
              initialViewTab={addonsInitialViewTab}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              transactions={transactions}
              onOpenReceipt={(trx) => setActiveReceipt(trx)}
              settings={settings}
              pendingSyncIds={getPendingQueue().map((t) => t.id || t.invoiceNumber)}
              onManualSync={handleManualSync}
              isSyncing={isSyncing}
              isOnline={isOnline}
            />
          )}

          {activeTab === 'settings' && currentUser?.role !== 'cashier' && (
            <SettingsView
              settings={settings}
              onSaveSettings={saveSettingsLocally}
              onResetData={handleResetData}
              currentUser={currentUser}
              storeId={activeStoreId}
              isOffline={
                cloudStatus === 'offline' ||
                (typeof navigator !== 'undefined' && !navigator.onLine)
              }
            />
          )}

          {activeTab === 'deploy' && currentUser?.role !== 'cashier' && (
            <AboutAppView
              storeName={settings?.storeName}
              storeId={activeStoreId}
              cloudStatus={cloudStatus}
              isOnline={isOnline}
              isPwaInstalled={isPwaInstalled}
            />
          )}
        </main>
      </div>

      {/* Thermal Receipt Print Modal */}
      {activeReceipt && (
        <ReceiptPrint
          transaction={activeReceipt}
          settings={settings}
          onClose={() => setActiveReceipt(null)}
          onNewTransaction={() => setActiveTab('pos')}
        />
      )}

      {/* Z-Report Modal setelah Tutup Shift */}
      {activeZReportShift && (
        <ShiftZReportModal
          shift={activeZReportShift}
          settings={settings}
          onClose={() => setActiveZReportShift(null)}
        />
      )}

      {/* Add-On Upgrade Modal: Offline Ready (PWA) */}
      <UpgradeModal
        isOpen={isPwaUpgradeOpen}
        onClose={() => setIsPwaUpgradeOpen(false)}
        onUnlock={() => {
          const unlocked = Array.from(
            new Set([...(settings.unlockedFeatures || []), 'pwa_offline'])
          );
          saveSettingsLocally({ ...settings, unlockedFeatures: unlocked });
        }}
        settings={settings}
        storeName={settings?.storeName}
        featureCode="pwa_offline"
        featureTitle="Offline Ready (PWA)"
        featureDescription="Install Possify sebagai aplikasi Android/Desktop agar tetap bisa dibuka dan di-refresh tanpa internet."
        featureBenefits={[
          'Install Possify di Laptop (Windows/Mac) maupun HP Android/iOS tanpa Play Store',
          'Tetap bisa dibuka & di-refresh meskipun internet mati total',
          'Tampilan aplikasi penuh (standalone) tanpa bar URL browser',
          'Transaksi offline otomatis sinkron ke Cloud saat internet menyala kembali',
        ]}
      />

      {/* Modal Pilih Durasi Perpanjangan Sewa Possify */}
      {isRenewPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl max-w-sm w-full p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-slate-900">Pilih Paket Perpanjangan</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Perpanjang masa aktif sewa aplikasi Possify untuk toko Anda.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsRenewPickerOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {SUBSCRIPTION_PLANS.map((plan) => {
                const active = selectedRenewPlan.code === plan.code;
                return (
                  <button
                    key={plan.code}
                    type="button"
                    onClick={() => setSelectedRenewPlan(plan)}
                    className={`p-3 rounded-xl border text-left transition-all relative ${
                      active
                        ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-500/30'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    {plan.badge && (
                      <span className="absolute -top-2 right-2 px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[9px] font-extrabold uppercase">
                        {plan.badge}
                      </span>
                    )}
                    <div className="font-bold text-slate-900 text-xs">{plan.label}</div>
                    <div className="text-[10px] text-slate-500">{plan.shortLabel}</div>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => {
                setIsRenewPickerOpen(false);
                setIsRenewModalOpen(true);
              }}
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold"
            >
              Lanjut Pembayaran ({selectedRenewPlan.label})
            </button>
          </div>
        </div>
      )}

      {/* Modal Perpanjangan Langganan CentPOS */}
      <UpgradeModal
        isOpen={isRenewModalOpen}
        onClose={() => setIsRenewModalOpen(false)}
        onUnlock={() => {
          setSubscriptionInfo((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'active',
                  isExpired: false,
                  daysLeft: (prev.daysLeft ?? 0) + selectedRenewPlan.days,
                }
              : null
          );
          setSyncNotice(`Masa aktif Possify berhasil diperpanjang ${selectedRenewPlan.label}!`);
        }}
        settings={settings}
        storeName={settings?.storeName}
        featureCode={selectedRenewPlan.code}
        featureTitle={selectedRenewPlan.title}
        featureDescription={selectedRenewPlan.description}
        featureBenefits={[
          `Akses penuh menu Kasir (POS), Manajemen Produk, dan Laporan Penjualan selama ${selectedRenewPlan.shortLabel}`,
          'Sinkronisasi cloud Supabase otomatis tetap aktif tanpa gangguan',
          'Seluruh data transaksi, produk, dan pengaturan toko tetap terjaga',
        ]}
      />

      {/* Panduan Install Manual (untuk iOS Safari / jika prompt browser tidak muncul) */}
      {isPwaGuideOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl max-w-sm w-full p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900">Pasang Possify (Offline Ready)</h3>
              <button
                onClick={() => setIsPwaGuideOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>
            <div className="space-y-2.5 text-slate-600 leading-relaxed">
              <p>
                Fitur <b>Offline Ready (PWA)</b> sudah aktif di toko Anda. Untuk memasang ikon aplikasi ke perangkat ini:
              </p>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                <p><b>• Chrome / Edge (Laptop &amp; Android):</b> Klik ikon <b>Install</b> di ujung kanan kolom URL atau menu <b>⋮ → Install Possify</b>.</p>
                <p><b>• iPhone / iPad (Safari):</b> Tap ikon <b>Share (↑)</b> lalu pilih <b>Add to Home Screen</b>.</p>
              </div>
            </div>
            <button
              onClick={() => setIsPwaGuideOpen(false)}
              className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
