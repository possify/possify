'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Lock, 
  Sparkles, 
  Check, 
  Crown, 
  MessageSquare, 
  ShieldCheck, 
  X, 
  CreditCard, 
  Loader2, 
  AlertCircle,
  ExternalLink,
  CheckCircle2,
  WifiOff,
  RefreshCw,
  Clock
} from 'lucide-react';
import { StoreSettings } from '../types/pos';
import { formatCurrency } from '../utils/format';
import { useDialog } from './DialogProvider';
import { getSubscriptionPlan } from '../lib/subscriptionPlans';

interface CmsFeatureItem {
  feature_code: string;
  name: string;
  description: string;
  price: number;
  billing_type: 'one_time' | 'monthly';
}

export interface UpgradeBundleItem {
  code: string;
  title: string;
  price: number;
  billingType: 'one_time' | 'monthly';
}

const ADDON_DURATION_OPTIONS = [
  { months: 1, label: '1 Bulan', shortLabel: '30 Hari' },
  { months: 3, label: '3 Bulan', shortLabel: '90 Hari' },
  { months: 6, label: '6 Bulan', shortLabel: '180 Hari' },
  { months: 12, label: '1 Tahun', shortLabel: '365 Hari' },
] as const;

const createMidtransOrderId = (code: string) =>
  `POSSIFY-${code.toUpperCase().slice(0, 12)}-${Date.now()}`;

interface UpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUnlock: () => void;
  settings?: StoreSettings;
  storeName?: string;
  featureCode?: string;
  featureTitle?: string;
  featureDescription?: string;
  featureBenefits?: string[];
  bundleItems?: UpgradeBundleItem[];
}

export const UpgradeModal: React.FC<UpgradeModalProps> = ({
  isOpen,
  onClose,
  onUnlock,
  settings,
  storeName,
  featureCode = 'multi_tier_pricing',
  featureTitle,
  featureDescription,
  featureBenefits,
  bundleItems,
}) => {
  const { showAlert } = useDialog();
  const [isLoading, setIsLoading] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);
  const [showManualVerify, setShowManualVerify] = useState(false);
  const [manualOrderId, setManualOrderId] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  const [selectedMonths, setSelectedMonths] = useState<number>(1);
  const unlockedOnceRef = useRef(false);
  const [cmsConfig, setCmsConfig] = useState<{
    connected: boolean;
    environment?: 'production' | 'sandbox';
    isProduction?: boolean;
    app?: {
      slug?: string;
      name?: string;
      app_code?: string;
      addon_discount_3m?: number;
      addon_discount_6m?: number;
      addon_discount_12m?: number;
    } | null;
    midtransClientKey?: string;
    hasServerKey?: boolean;
    paymentMethods?: { channel_code: string; name: string; provider: string }[];
    features?: CmsFeatureItem[];
  } | null>(null);

  const isBundle = Boolean(bundleItems && bundleItems.length > 0);
  const effectiveFeatureCode =
    bundleItems && bundleItems.length === 1 ? bundleItems[0].code : featureCode;
  const matchedFeature = cmsConfig?.features?.find(
    (f) => f.feature_code.toLowerCase() === effectiveFeatureCode.toLowerCase()
  );

  const matchedSubPlan = getSubscriptionPlan(effectiveFeatureCode);
  const defaultPrice =
    matchedSubPlan?.defaultPrice ??
    (effectiveFeatureCode === 'table_management' || effectiveFeatureCode === 'table_layout_config'
      ? 49000
      : effectiveFeatureCode === 'promo_campaigns' || effectiveFeatureCode === 'advanced_reports'
      ? 79000
      : effectiveFeatureCode === 'kitchen_display'
      ? 99000
      : effectiveFeatureCode === 'home_delivery' || effectiveFeatureCode === 'employee_management'
      ? 99000
      : effectiveFeatureCode === 'table_reservation'
      ? 99000
      : (settings?.multiTierModulePrice || 99000));

  const isMonthlyAddon = Boolean(
    !matchedSubPlan &&
      (isBundle
        ? (bundleItems || []).some((item) => {
            const cmsMatch = cmsConfig?.features?.find(
              (f) => f.feature_code.toLowerCase() === item.code.toLowerCase()
            );
            return (cmsMatch?.billing_type || item.billingType) === 'monthly';
          })
        : matchedFeature?.billing_type === 'monthly')
  );
  const activeMonths = isMonthlyAddon ? selectedMonths : 1;

  const getDiscountPercent = (months: number): number => {
    if (!isMonthlyAddon) return 0;
    const clamp = (val: unknown, fallback: number) => {
      const n = Number(val);
      if (val === undefined || val === null || !Number.isFinite(n)) return fallback;
      return Math.min(90, Math.max(0, n));
    };
    if (months === 3) return clamp(cmsConfig?.app?.addon_discount_3m, 5);
    if (months === 6) return clamp(cmsConfig?.app?.addon_discount_6m, 10);
    if (months === 12) return clamp(cmsConfig?.app?.addon_discount_12m, 15);
    return 0;
  };
  const activeDiscountPercent = getDiscountPercent(activeMonths);

  const rawBundleTotalPrice = isBundle
    ? (bundleItems || []).reduce((sum, item) => {
        const cmsMatch = cmsConfig?.features?.find(
          (f) => f.feature_code.toLowerCase() === item.code.toLowerCase()
        );
        const unitPrice =
          cmsMatch && Number(cmsMatch.price) > 0 ? Number(cmsMatch.price) : item.price;
        const itemIsMonthly = (cmsMatch?.billing_type || item.billingType) === 'monthly';
        return sum + unitPrice * (itemIsMonthly ? activeMonths : 1);
      }, 0)
    : 0;

  const bundleTotalPrice = isBundle
    ? (bundleItems || []).reduce((sum, item) => {
        const cmsMatch = cmsConfig?.features?.find(
          (f) => f.feature_code.toLowerCase() === item.code.toLowerCase()
        );
        const unitPrice =
          cmsMatch && Number(cmsMatch.price) > 0 ? Number(cmsMatch.price) : item.price;
        const itemIsMonthly = (cmsMatch?.billing_type || item.billingType) === 'monthly';
        const rawItemTotal = unitPrice * (itemIsMonthly ? activeMonths : 1);
        const itemDiscount = itemIsMonthly ? activeDiscountPercent : 0;
        return sum + (itemDiscount > 0 ? Math.round(rawItemTotal * (1 - itemDiscount / 100)) : rawItemTotal);
      }, 0)
    : 0;

  const singleUnitPrice =
    (matchedFeature && Number(matchedFeature.price) > 0 ? Number(matchedFeature.price) : null) ||
    defaultPrice;
  const rawPrice = isBundle ? rawBundleTotalPrice : singleUnitPrice * activeMonths;
  const price = isBundle
    ? bundleTotalPrice
    : activeDiscountPercent > 0
    ? Math.round(rawPrice * (1 - activeDiscountPercent / 100))
    : rawPrice;
  const displayTitle = isBundle
    ? featureTitle ||
      (bundleItems!.length === 1
        ? `Perpanjang ${bundleItems![0].title}`
        : `Perpanjang ${bundleItems!.length} Add-On Sekaligus`)
    : matchedFeature?.name || featureTitle || 'Multi-Tier Pricing';
  const displayDesc = isBundle
    ? featureDescription || 'Perpanjang masa aktif seluruh add-on terpilih dalam 1 pembayaran.'
    : matchedFeature?.description ||
      featureDescription ||
      'Buka kunci fitur harga khusus untuk Agen, Reseller, dan Member Toko Anda.';
  const activeDurationOpt = ADDON_DURATION_OPTIONS.find((d) => d.months === activeMonths);
  const billingLabel = isMonthlyAddon
    ? `/ ${activeDurationOpt?.label || `${activeMonths} Bulan`} (${activeDurationOpt?.shortLabel || `${activeMonths * 30} Hari`})`
    : matchedSubPlan
    ? `/ ${matchedSubPlan.label} (${matchedSubPlan.shortLabel})`
    : '/ Sekali Beli (Permanen)';

  const isProduction = Boolean(
    cmsConfig?.isProduction ?? cmsConfig?.environment === 'production'
  );
  const clientKey = cmsConfig?.midtransClientKey?.trim() || '';
  const hasServerKey = Boolean(cmsConfig?.hasServerKey);
  const isGatewayConfigured = Boolean(clientKey && hasServerKey);

  const [isOnline, setIsOnline] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  });

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Ambil konfigurasi terbaru dari CentPay CMS saat modal dibuka
  useEffect(() => {
    if (!isOpen) return;
    let active = true;

    fetch('/api/payment/cms-config')
      .then((r) => r.json())
      .then((data) => {
        if (active && data) {
          setCmsConfig(data);
        }
      })
      .catch((err) => {
        console.error('Gagal memuat config CentPay CMS:', err);
      });

    return () => {
      active = false;
    };
  }, [isOpen]);

  // Load Midtrans Snap JS dynamically
  useEffect(() => {
    if (!isOpen) {
      setErrorMessage(null);
      setIsSuccess(false);
      setIsLoading(false);
      setIsCheckingStatus(false);
      setPendingOrderId(null);
      setShowManualVerify(false);
      setManualOrderId('');
      unlockedOnceRef.current = false;
      return;
    }

    try {
      const savedPending = localStorage.getItem(`centpos_pending_addon_${featureCode}`);
      if (savedPending) {
        setPendingOrderId(savedPending);
      }
    } catch {}

    const snapScriptUrl = isProduction
      ? 'https://app.midtrans.com/snap/snap.js'
      : 'https://app.sandbox.midtrans.com/snap/snap.js';

    // Remove existing script if mode changed
    const existingScript = document.getElementById('midtrans-snap-script') as HTMLScriptElement | null;
    if (existingScript) {
      if (existingScript.src === snapScriptUrl && existingScript.getAttribute('data-client-key') === clientKey) {
        return;
      }
      existingScript.remove();
    }

    if (clientKey) {
      const script = document.createElement('script');
      script.id = 'midtrans-snap-script';
      script.src = snapScriptUrl;
      script.setAttribute('data-client-key', clientKey);
      script.async = true;
      document.body.appendChild(script);
    }
  }, [isOpen, clientKey, isProduction]);

  const settingsStoreName = settings?.storeName;

  const activateAddonAfterPayment = useCallback(async () => {
    if (unlockedOnceRef.current) return;
    unlockedOnceRef.current = true;
    setPendingOrderId(null);
    setErrorMessage(null);
    let storedMonths = activeMonths;
    try {
      const rawMonths = Number(
        localStorage.getItem(`centpos_pending_addon_months_${featureCode}`)
      );
      if ([1, 3, 6, 12].includes(rawMonths)) {
        storedMonths = rawMonths;
      }
      localStorage.removeItem(`centpos_pending_addon_${featureCode}`);
      localStorage.removeItem(`centpos_pending_addon_months_${featureCode}`);
      window.dispatchEvent(new Event('centpos:pending-addons-updated'));
    } catch {}

    try {
      const rawUser =
        localStorage.getItem('centpos_user') ||
        localStorage.getItem('centpos_auth_user');
      const parsedUser = rawUser ? JSON.parse(rawUser) : null;
      const storeCode =
        parsedUser?.store_id ||
        parsedUser?.storeId ||
        (parsedUser?.id && parsedUser.id !== 'demo'
          ? `store-${parsedUser.id}`
          : 'default-store');
      const ownerEmail = parsedUser?.email || '';
      const billingType =
        matchedFeature?.billing_type === 'monthly' ? 'monthly' : 'permanent';
      const durationDays = storedMonths === 12 ? 365 : storedMonths * 30;

      const syncRes = await fetch('/api/payment/cms-client-addons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          isBundle && bundleItems
            ? {
                storeCode,
                storeName: storeName || settingsStoreName || 'Possify Store',
                ownerEmail,
                durationMonths: storedMonths,
                durationDays,
                addons: bundleItems.map((item) => {
                  const itemBilling = item.billingType === 'monthly' ? 'monthly' : 'permanent';
                  return {
                    addonCode: item.code,
                    addonName: item.title,
                    billingType: itemBilling,
                    durationMonths: itemBilling === 'monthly' ? storedMonths : undefined,
                    durationDays: itemBilling === 'monthly' ? durationDays : undefined,
                  };
                }),
              }
            : {
                storeCode,
                storeName: storeName || settingsStoreName || 'Possify Store',
                ownerEmail,
                addonCode: effectiveFeatureCode,
                addonName: matchedFeature?.name || featureTitle || effectiveFeatureCode,
                billingType,
                durationMonths: billingType === 'monthly' ? storedMonths : undefined,
                durationDays: billingType === 'monthly' ? durationDays : undefined,
              }
        ),
      });
      if (!syncRes.ok) {
        console.warn('CMS addon sync returned non-OK:', syncRes.status);
      }
    } catch (syncErr) {
      console.warn('CMS addon sync warning:', syncErr);
    }

    setIsSuccess(true);
    onUnlock();
    setTimeout(() => {
      onClose();
    }, 2000);
  }, [activeMonths, bundleItems, effectiveFeatureCode, featureCode, featureTitle, isBundle, matchedFeature, onClose, onUnlock, settingsStoreName, storeName]);

  const checkMidtransOrderStatus = useCallback(
    async (orderIdToCheck: string, options?: { silent?: boolean }) => {
      if (!orderIdToCheck || unlockedOnceRef.current) return 'unknown';
      if (!options?.silent) setIsCheckingStatus(true);
      try {
        const res = await fetch('/api/payment/midtrans/status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId: orderIdToCheck,
          }),
        });
        const data = await res.json();
        const trxStatus = String(data?.transaction_status || '').toLowerCase();
        const fraudStatus = String(data?.fraud_status || '').toLowerCase();

        const isPaid =
          (trxStatus === 'settlement' || trxStatus === 'capture') &&
          fraudStatus !== 'deny' &&
          fraudStatus !== 'challenge';

        if (isPaid) {
          await activateAddonAfterPayment();
          return 'paid';
        }

        if (trxStatus === 'expire' || trxStatus === 'cancel' || trxStatus === 'deny') {
          setPendingOrderId(null);
          try {
            localStorage.removeItem(`centpos_pending_addon_${featureCode}`);
            window.dispatchEvent(new Event('centpos:pending-addons-updated'));
          } catch {}
          setErrorMessage(
            trxStatus === 'expire'
              ? 'Waktu pembayaran habis. Silakan buat transaksi baru.'
              : 'Pembayaran dibatalkan atau ditolak oleh penyedia pembayaran.'
          );
          return 'failed';
        }

        if (trxStatus === 'pending') {
          return 'pending';
        }

        return 'unknown';
      } catch (err) {
        console.warn('Gagal memeriksa status Midtrans:', err);
        return 'unknown';
      } finally {
        if (!options?.silent) setIsCheckingStatus(false);
      }
    },
    [activateAddonAfterPayment, featureCode]
  );

  // Polling otomatis saat transaksi masih berstatus pending (QRIS / Virtual Account / dll.)
  useEffect(() => {
    if (!isOpen || !pendingOrderId || isSuccess) return;

    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 75; // ~5 menit (interval 4 detik)

    const intervalId = window.setInterval(async () => {
      if (cancelled || unlockedOnceRef.current) return;
      attempts += 1;
      const result = await checkMidtransOrderStatus(pendingOrderId, { silent: true });
      if (result === 'paid' || result === 'failed' || attempts >= maxAttempts) {
        window.clearInterval(intervalId);
      }
    }, 4000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [checkMidtransOrderStatus, isOpen, isSuccess, pendingOrderId]);

  if (!isOpen) return null;

  const features =
    isBundle && bundleItems
      ? bundleItems.map((item) => {
          const cmsMatch = cmsConfig?.features?.find(
            (f) => f.feature_code.toLowerCase() === item.code.toLowerCase()
          );
          const unitPrice =
            cmsMatch && Number(cmsMatch.price) > 0 ? Number(cmsMatch.price) : item.price;
          return `${item.title} — ${formatCurrency(unitPrice)}`;
        })
      : featureBenefits || [
          'Tentukan Harga Khusus untuk Agen, Reseller, & Grosir',
          'Tingkatan Harga Spesial untuk Member VIP Toko',
          'Switch harga instan 1-klik di layar kasir POS saat checkout',
          'Kalkulasi otomatis margin laba & diskon bertingkat',
          'Cetak struk belanja resmi dengan label Tipe Harga',
          'Meningkatkan omset grosir dan loyalitas langganan toko',
        ];

  const handlePayWithMidtrans = async () => {
    setIsLoading(true);
    setErrorMessage(null);
    const createdOrderId = createMidtransOrderId(featureCode);

    try {
      const res = await fetch('/api/payment/midtrans/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: createdOrderId,
          featureCode: effectiveFeatureCode,
          featureCodes: isBundle && bundleItems ? bundleItems.map((i) => i.code) : undefined,
          durationMonths: activeMonths,
          grossAmount: price,
          storeName: storeName || settings?.storeName || 'Possify User',
          customerPhone: settings?.phone || '081234567890',
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.token) {
        throw new Error(data.error || 'Gagal membuat sesi pembayaran Midtrans.');
      }

      try {
        localStorage.setItem(`centpos_pending_addon_${featureCode}`, createdOrderId);
        localStorage.setItem(`centpos_pending_addon_months_${featureCode}`, String(activeMonths));
        window.dispatchEvent(new Event('centpos:pending-addons-updated'));
      } catch {}

      const snap = (window as any).snap;

      if (!snap || typeof snap.pay !== 'function') {
        // Fallback jika popup snap belum termuat sempurna: arahkan ke redirect_url jika tersedia
        if (data.redirect_url) {
          setPendingOrderId(createdOrderId);
          window.open(data.redirect_url, '_blank');
          return;
        }
        throw new Error('Script Snap Midtrans belum siap. Periksa koneksi internet atau Client Key Anda.');
      }

      snap.pay(data.token, {
        onSuccess: (result: any) => {
          console.log('Midtrans Payment Success:', result);
          void activateAddonAfterPayment();
        },
        onPending: (result: any) => {
          console.log('Midtrans Payment Pending:', result);
          const orderIdFromSnap =
            typeof result?.order_id === 'string' && result.order_id.trim()
              ? result.order_id.trim()
              : createdOrderId;
          setPendingOrderId(orderIdFromSnap);
        },
        onError: (result: any) => {
          console.error('Midtrans Payment Error:', result);
          setErrorMessage('Pembayaran gagal atau terjadi kendala dari pihak penyedia pembayaran.');
        },
        onClose: () => {
          console.log('Customer closed Snap modal; verifying payment status...');
          if (!unlockedOnceRef.current) {
            void checkMidtransOrderStatus(createdOrderId, { silent: true }).then((status) => {
              if (status === 'pending') {
                setPendingOrderId(createdOrderId);
              }
            });
          }
        },
      });
    } catch (err: any) {
      console.error(err);
      setErrorMessage(err?.message || 'Terjadi kesalahan saat memproses pembayaran.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full max-h-[92vh] overflow-hidden border border-slate-100 flex flex-col relative animate-in zoom-in-95 duration-150">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute right-4 top-4 z-10 w-8 h-8 rounded-full bg-black/20 hover:bg-black/30 text-white flex items-center justify-center transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Premium Header */}
        <div className="bg-gradient-to-br from-indigo-700 via-blue-700 to-indigo-900 p-5 sm:p-6 text-white text-center relative overflow-hidden shrink-0">
          <div className="absolute -right-8 -bottom-8 w-32 h-32 bg-white/10 rounded-full blur-xl pointer-events-none" />
          <div className="absolute -left-8 -top-8 w-32 h-32 bg-blue-400/20 rounded-full blur-xl pointer-events-none" />

          <div className="w-12 h-12 sm:w-14 sm:h-14 bg-white/20 backdrop-blur-md rounded-2xl mx-auto flex items-center justify-center text-amber-300 mb-2.5 shadow-inner border border-white/20">
            <Crown className="w-7 h-7 sm:w-8 sm:h-8 drop-shadow-md" />
          </div>

          <div className="inline-flex items-center gap-1 bg-amber-400/20 text-amber-200 text-[10px] font-bold px-2.5 py-0.5 rounded-full border border-amber-300/30 mb-2 uppercase tracking-wider">
            <Lock className="w-3 h-3" />
            <span>Modul Add-On Premium</span>
          </div>

          <h3 className="text-lg sm:text-xl font-bold tracking-tight">{displayTitle}</h3>
          <p className="text-blue-100 text-xs mt-1 max-w-xs mx-auto">
            {displayDesc}
          </p>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto flex-1 overscroll-contain">
          {/* Success Banner */}
          {isSuccess && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-center space-y-2 animate-in zoom-in-95">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
              <h4 className="font-bold text-emerald-900 text-sm">Pembayaran Berhasil!</h4>
              <p className="text-emerald-700 text-xs">
                Modul <b>{displayTitle}</b> telah aktif di toko Anda.
              </p>
            </div>
          )}

          {/* Benefit Checklist */}
          {!isSuccess && (
            <div className="space-y-2.5">
              <span className="font-bold text-slate-800 block text-xs">
                Keuntungan Menggunakan Modul Ini:
              </span>
              <div className="space-y-2">
                {features.map((feat, idx) => (
                  <div key={idx} className="flex items-start gap-2.5 text-slate-600">
                    <div className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5">
                      <Check className="w-3 h-3 stroke-[3]" />
                    </div>
                    <span className="leading-tight">{feat}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Duration Selector (for monthly add-ons) */}
          {!isSuccess && isMonthlyAddon && (
            <div className="space-y-2">
              <span className="font-bold text-slate-800 block text-xs">
                Pilih Durasi Masa Aktif:
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {ADDON_DURATION_OPTIONS.map((opt) => {
                  const isSelected = selectedMonths === opt.months;
                  const pct = getDiscountPercent(opt.months);
                  return (
                    <button
                      key={opt.months}
                      type="button"
                      onClick={() => setSelectedMonths(opt.months)}
                      className={`p-2.5 rounded-xl border text-center transition-all relative ${
                        isSelected
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40'
                      }`}
                    >
                      {pct > 0 && (
                        <span
                          className={`inline-block text-[9px] font-bold px-1.5 py-0.5 rounded-full mb-1 ${
                            isSelected
                              ? 'bg-amber-300 text-slate-900'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          Hemat {pct}%
                        </span>
                      )}
                      <div className="font-bold text-xs">{opt.label}</div>
                      <div
                        className={`text-[10px] mt-0.5 ${
                          isSelected ? 'text-indigo-100' : 'text-slate-400'
                        }`}
                      >
                        {opt.shortLabel}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Pricing Box */}
          <div className="p-3.5 bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-2xl flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-semibold text-blue-700 uppercase tracking-wider">
                  Biaya Modul Lisensi
                </span>
                {activeDiscountPercent > 0 && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                    Hemat {activeDiscountPercent}%
                  </span>
                )}
              </div>
              {activeDiscountPercent > 0 && rawPrice > price && (
                <div className="text-[11px] text-slate-400 line-through mt-0.5">
                  {formatCurrency(rawPrice)}
                </div>
              )}
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-base font-extrabold text-slate-900">
                  {formatCurrency(price)}
                </span>
                <span className="text-[10px] text-slate-500 font-medium">{billingLabel}</span>
              </div>
            </div>
            <div className="bg-blue-600 text-white p-2 rounded-xl">
              <ShieldCheck className="w-5 h-5" />
            </div>
          </div>

          {/* Offline Notice */}
          {!isOnline && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2 text-amber-800 text-xs">
              <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <div className="flex-1 leading-snug">
                <span>Perangkat sedang offline. Pembelian dan perpanjangan add-on memerlukan koneksi internet aktif.</span>
              </div>
            </div>
          )}

          {/* Pending Payment Banner */}
          {pendingOrderId && !isSuccess && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl space-y-2.5 text-xs">
              <div className="flex items-start gap-2 text-amber-900">
                <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <div className="flex-1 leading-snug">
                  <div className="font-bold">Menunggu Verifikasi Pembayaran</div>
                  <p className="text-[11px] text-amber-700 mt-0.5">
                    Sistem mengecek status otomatis setiap beberapa detik. Jika Anda sudah membayar, klik tombol di bawah untuk aktivasi instan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isCheckingStatus}
                onClick={async () => {
                  const status = await checkMidtransOrderStatus(pendingOrderId);
                  if (status === 'pending' || status === 'unknown') {
                    void showAlert({
                      title: 'Pembayaran Masih Diproses',
                      message: 'Status transaksi masih menunggu konfirmasi dari penyedia pembayaran. Coba beberapa saat lagi.',
                      variant: 'info',
                    });
                  }
                }}
                className="w-full py-2 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                {isCheckingStatus ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Memeriksa Status...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Cek Status Pembayaran</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* Error Message */}
          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-rose-700 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex-1 leading-snug">
                <span>{errorMessage}</span>
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="space-y-2 pt-1">
            {/* Tombol Utama: Bayar Otomatis via Midtrans Snap */}
            <button
              type="button"
              onClick={handlePayWithMidtrans}
              disabled={isLoading || isSuccess || !isGatewayConfigured || !isOnline}
              className="w-full py-3 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 active:scale-98 disabled:opacity-60 text-white rounded-xl text-xs font-bold shadow-md transition-all flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>Menghubungi Midtrans...</span>
                </>
              ) : !isGatewayConfigured ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>Memuat Pembayaran...</span>
                </>
              ) : (
                <>
                  <CreditCard className="w-4 h-4 text-amber-300" />
                  <span>Bayar Sekarang</span>
                </>
              )}
            </button>
          </div>

          <p className="text-[10px] text-center text-slate-400">
            * Pembayaran didukung oleh Midtrans (QRIS, VA BCA/Mandiri/BRI/BNI, GoPay, ShopeePay).
          </p>

          {/* Verifikasi Manual Order ID bagi transaksi yang sudah terbayar sebelumnya */}
          {!isSuccess && (
            <div className="pt-1 border-t border-slate-100">
              {!showManualVerify ? (
                <button
                  type="button"
                  onClick={() => setShowManualVerify(true)}
                  className="w-full text-center text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 py-1"
                >
                  Sudah bayar tapi belum aktif? Verifikasi Order ID
                </button>
              ) : (
                <div className="space-y-2 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700">
                      Verifikasi Order ID Midtrans
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowManualVerify(false)}
                      className="text-[10px] text-slate-400 hover:text-slate-600"
                    >
                      Tutup
                    </button>
                  </div>
                  <input
                    type="text"
                    value={manualOrderId}
                    onChange={(e) => setManualOrderId(e.target.value)}
                    placeholder={`Contoh: POSSIFY-${featureCode.toUpperCase().slice(0, 12)}-...`}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    disabled={isCheckingStatus || !manualOrderId.trim() || !isOnline}
                    onClick={async () => {
                      const trimmed = manualOrderId.trim();
                      const expectedPrefix = `POSSIFY-${featureCode.toUpperCase().slice(0, 12)}-`;
                      const legacyPrefix = `CENTPOS-${featureCode.toUpperCase().slice(0, 12)}-`;
                      const upper = trimmed.toUpperCase();
                      if (
                        (upper.startsWith('POSSIFY-') || upper.startsWith('CENTPOS-')) &&
                        !upper.startsWith(expectedPrefix) &&
                        !upper.startsWith(legacyPrefix)
                      ) {
                        setErrorMessage(
                          `Order ID tersebut bukan untuk modul ini (harus berawalan ${expectedPrefix}).`
                        );
                        return;
                      }
                      setErrorMessage(null);
                      const status = await checkMidtransOrderStatus(trimmed);
                      if (status === 'pending' || status === 'unknown') {
                        setErrorMessage(
                          'Transaksi belum berstatus lunas (settlement) atau Order ID tidak ditemukan di mode pembayaran saat ini.'
                        );
                      }
                    }}
                    className="w-full py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    {isCheckingStatus ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Memeriksa...</span>
                      </>
                    ) : (
                      <>
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Verifikasi &amp; Aktifkan</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
