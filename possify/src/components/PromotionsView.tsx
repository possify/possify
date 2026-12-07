'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Lock,
  MessageCircle,
  Plus,
  RefreshCw,
  Sparkles,
  Tag,
  Ticket,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  Product,
  PromoBannerTheme,
  PromoDiscountType,
  PromoMode,
  PromoTargetScope,
  StorePromotion,
  StoreSettings,
} from '../types/pos';
import { formatCurrency } from '../utils/format';
import { getTodayIsoDate, isPromoActiveToday } from '../lib/promoUtils';
import { PromoWaModal } from './PromoWaModal';
import { UpgradeModal } from './UpgradeModal';

interface PromotionsViewProps {
  products: Product[];
  settings: StoreSettings;
  onSaveSettings: (settings: StoreSettings) => void | Promise<any>;
  storeId?: string;
  isOffline?: boolean;
}

const THEME_STYLES: Record<
  PromoBannerTheme,
  { label: string; gradient: string; pill: string; emoji: string }
> = {
  ramadhan: {
    label: 'Ramadhan / Event (Emerald)',
    gradient: 'from-emerald-700 via-teal-600 to-emerald-800',
    pill: 'bg-emerald-100 text-emerald-800',
    emoji: '🌙',
  },
  new_menu: {
    label: 'Menu Baru (Violet)',
    gradient: 'from-violet-700 via-purple-600 to-indigo-700',
    pill: 'bg-violet-100 text-violet-800',
    emoji: '✨',
  },
  flash: {
    label: 'Flash Sale / Diskon (Rose)',
    gradient: 'from-rose-600 via-pink-600 to-orange-600',
    pill: 'bg-rose-100 text-rose-800',
    emoji: '🔥',
  },
  happy_hour: {
    label: 'Happy Hour (Amber)',
    gradient: 'from-amber-500 via-orange-500 to-amber-600',
    pill: 'bg-amber-100 text-amber-900',
    emoji: '☀️',
  },
};

const PROMO_MIGRATION_SQL = `-- Jalankan di Supabase SQL Editor proyek CentPOS Anda
CREATE TABLE IF NOT EXISTS public.store_promotions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL DEFAULT 'auto',
  theme TEXT NOT NULL DEFAULT 'ramadhan',
  voucher_code TEXT NOT NULL DEFAULT '',
  discount_type TEXT NOT NULL DEFAULT 'percent',
  discount_value NUMERIC NOT NULL DEFAULT 10,
  max_discount NUMERIC NOT NULL DEFAULT 0,
  min_order NUMERIC NOT NULL DEFAULT 0,
  target_scope TEXT NOT NULL DEFAULT 'all',
  target_value TEXT NOT NULL DEFAULT '',
  badge_label TEXT NOT NULL DEFAULT 'PROMO',
  show_banner BOOLEAN NOT NULL DEFAULT true,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  quota INTEGER,
  used_count INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_store_promotions_store
  ON public.store_promotions (store_id, is_active);

CREATE INDEX IF NOT EXISTS idx_store_promotions_voucher
  ON public.store_promotions (store_id, voucher_code);`;

export const PromotionsView: React.FC<PromotionsViewProps> = ({
  products,
  settings,
  onSaveSettings,
  storeId,
  isOffline = false,
}) => {
  const activeStoreId = storeId || 'default-store';
  const cacheKey = `centpos_promotions_${activeStoreId}`;
  const isUnlocked = Boolean(settings?.unlockedFeatures?.includes('promo_campaigns'));
  const todayStr = useMemo(() => getTodayIsoDate(), []);

  const [isDeviceOnline, setIsDeviceOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isServerUnreachable, setIsServerUnreachable] = useState(false);

  useEffect(() => {
    const onOnline = () => {
      setIsDeviceOnline(true);
      setIsServerUnreachable(false);
    };
    const onOffline = () => setIsDeviceOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const isOfflineMode = Boolean(isOffline || !isDeviceOnline || isServerUnreachable);

  const [promotions, setPromotions] = useState<StorePromotion[]>([]);
  const [filterTab, setFilterTab] = useState<'all' | 'active' | 'voucher' | 'auto'>('all');
  const [isLoading, setIsLoading] = useState(false);
  const [pendingMigration, setPendingMigration] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [waTargetPromo, setWaTargetPromo] = useState<StorePromotion | null>(null);

  // Modal Create Promo State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [fTitle, setFTitle] = useState('');
  const [fDesc, setFDesc] = useState('');
  const [fMode, setFMode] = useState<PromoMode>('auto');
  const [fTheme, setFTheme] = useState<PromoBannerTheme>('ramadhan');
  const [fVoucherCode, setFVoucherCode] = useState('');
  const [fQuota, setFQuota] = useState('');
  const [fDiscountType, setFDiscountType] = useState<PromoDiscountType>('percent');
  const [fDiscountValue, setFDiscountValue] = useState(15);
  const [fMaxDiscount, setFMaxDiscount] = useState(25000);
  const [fMinOrder, setFMinOrder] = useState(0);
  const [fTargetScope, setFTargetScope] = useState<PromoTargetScope>('all');
  const [fTargetValue, setFTargetValue] = useState('');
  const [fBadgeLabel, setFBadgeLabel] = useState('🔥 PROMO');
  const [fShowBanner, setFShowBanner] = useState(true);
  const [fStartDate, setFStartDate] = useState(todayStr);
  const [fEndDate, setFEndDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const productCategories = useMemo(() => {
    return Array.from(new Set(products.map((p) => p.category).filter(Boolean)));
  }, [products]);

  const fetchPromotions = useCallback(
    async (silent = false) => {
      if (!isUnlocked) return;
      if (!silent) setIsLoading(true);
      try {
        const res = await fetch(
          `/api/promotions?storeId=${encodeURIComponent(activeStoreId)}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        setIsServerUnreachable(false);
        const data = await res.json().catch(() => ({}));
        setPendingMigration(Boolean(data.pendingMigration));
        if (Array.isArray(data.promotions)) {
          setPromotions(data.promotions);
          try {
            localStorage.setItem(cacheKey, JSON.stringify(data.promotions));
          } catch {}
        }
      } catch {
        setIsServerUnreachable(true);
        try {
          const cached = localStorage.getItem(cacheKey);
          if (cached) setPromotions(JSON.parse(cached));
        } catch {}
      } finally {
        if (!silent) setIsLoading(false);
      }
    },
    [activeStoreId, cacheKey, isUnlocked]
  );

  useEffect(() => {
    if (!isUnlocked) return;
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) setPromotions(JSON.parse(cached));
    } catch {}
    fetchPromotions(false);
  }, [isUnlocked, cacheKey, fetchPromotions]);

  const stats = useMemo(() => {
    const active = promotions.filter((p) => isPromoActiveToday(p, todayStr));
    return {
      activeCount: active.length,
      voucherCount: active.filter((p) => p.mode === 'voucher').length,
      totalUsed: promotions.reduce((s, p) => s + Number(p.usedCount || 0), 0),
      bannerCount: active.filter((p) => p.showBanner).length,
    };
  }, [promotions, todayStr]);

  const filteredPromotions = useMemo(() => {
    if (filterTab === 'active') return promotions.filter((p) => p.isActive);
    if (filterTab === 'voucher') return promotions.filter((p) => p.mode === 'voucher');
    if (filterTab === 'auto') return promotions.filter((p) => p.mode !== 'voucher');
    return promotions;
  }, [promotions, filterTab]);

  const handleToggleActive = async (promo: StorePromotion) => {
    if (isOfflineMode) return;
    setUpdatingId(promo.id);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/promotions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: promo.id,
          storeId: activeStoreId,
          isActive: !promo.isActive,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal mengubah status promo.');
        return;
      }
      if (data.promotion) {
        setPromotions((prev) => {
          const next = prev.map((p) => (p.id === promo.id ? data.promotion : p));
          try {
            localStorage.setItem(cacheKey, JSON.stringify(next));
          } catch {}
          return next;
        });
      }
    } catch {
      setIsServerUnreachable(true);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeletePromo = async (promo: StorePromotion) => {
    if (isOfflineMode) return;
    setUpdatingId(promo.id);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/promotions?id=${encodeURIComponent(promo.id)}&storeId=${encodeURIComponent(activeStoreId)}`,
        { method: 'DELETE' }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErrorMsg(data.error || 'Gagal menghapus promo.');
        return;
      }
      setPromotions((prev) => {
        const next = prev.filter((p) => p.id !== promo.id);
        try {
          localStorage.setItem(cacheKey, JSON.stringify(next));
        } catch {}
        return next;
      });
      setNotice(`Promo "${promo.title}" berhasil dihapus.`);
    } catch {
      setIsServerUnreachable(true);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isOfflineMode) return;
    if (!fTitle.trim()) {
      setFormError('Judul promo wajib diisi.');
      return;
    }
    if (fMode === 'voucher' && !fVoucherCode.trim()) {
      setFormError('Kode voucher wajib diisi.');
      return;
    }
    if (fTargetScope !== 'all' && !fTargetValue) {
      setFormError('Pilih kategori atau produk target promo terlebih dahulu.');
      return;
    }

    setIsSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch('/api/promotions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId: activeStoreId,
          title: fTitle.trim(),
          description: fDesc.trim(),
          mode: fMode,
          theme: fTheme,
          voucherCode: fMode === 'voucher' ? fVoucherCode.trim().toUpperCase() : '',
          discountType: fDiscountType,
          discountValue: Number(fDiscountValue) || 10,
          maxDiscount: fDiscountType === 'percent' ? Math.max(0, Number(fMaxDiscount) || 0) : 0,
          minOrder: Math.max(0, Number(fMinOrder) || 0),
          targetScope: fTargetScope,
          targetValue: fTargetScope === 'all' ? '' : fTargetValue,
          badgeLabel: fBadgeLabel.trim() || '🔥 PROMO',
          showBanner: fShowBanner,
          startDate: fStartDate || todayStr,
          endDate: fEndDate || todayStr,
          quota: fMode === 'voucher' && fQuota.trim() ? Number(fQuota) : null,
          isActive: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.pendingMigration) setPendingMigration(true);
        setFormError(data.error || 'Gagal menyimpan promo baru.');
        return;
      }
      if (data.promotion) {
        setPromotions((prev) => {
          const next = [data.promotion, ...prev];
          try {
            localStorage.setItem(cacheKey, JSON.stringify(next));
          } catch {}
          return next;
        });
      }
      setFTitle('');
      setFDesc('');
      setFVoucherCode('');
      setFQuota('');
      setIsCreateOpen(false);
      setNotice(
        `Promo "${data.promotion?.title || ''}" berhasil dibuat & langsung sinkron ke Kasir, /order, dan /booking!`
      );
    } catch {
      setFormError('Koneksi terputus saat menyimpan promo.');
      setIsServerUnreachable(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopySql = () => {
    navigator.clipboard?.writeText(PROMO_MIGRATION_SQL).catch(() => {});
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2000);
  };

  const getTargetLabel = (p: StorePromotion) => {
    if (p.targetScope === 'all') return 'Semua Menu';
    if (p.targetScope === 'category') return `Kategori: ${p.targetValue}`;
    const prod = products.find((x) => x.id === p.targetValue);
    return `Menu: ${prod?.name || p.targetValue}`;
  };

  // ================= ADD-ON LOCK SCREEN =================
  if (!isUnlocked) {
    return (
      <div className="w-full max-w-4xl min-w-0 mx-auto p-3 sm:p-6 lg:p-8 box-border">
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="bg-gradient-to-br from-rose-600 via-pink-600 to-orange-600 p-6 sm:p-8 text-white">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-xs font-bold mb-4">
              <Lock className="w-3.5 h-3.5" /> Add-On Premium Possify
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              Promosi, Voucher &amp; Event
            </h1>
            <p className="text-rose-100 text-sm sm:text-base mt-2 max-w-2xl">
              Buat campaign Event Ramadhan, promo menu baru dengan harga coret otomatis, diskon
              kategori, hingga kode voucher berkuota — langsung sinkron ke Kasir POS, halaman /order,
              dan /booking.
            </p>
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-100">
                <Sparkles className="w-6 h-6 text-emerald-600 mb-2" />
                <h3 className="font-bold text-slate-900 text-sm">Banner Event &amp; Harga Coret</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Tampilkan banner Ramadhan atau badge Menu Baru di /order &amp; /booking tanpa
                  mengubah harga asli produk.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-violet-50/70 border border-violet-100">
                <Ticket className="w-6 h-6 text-violet-600 mb-2" />
                <h3 className="font-bold text-slate-900 text-sm">Kode Voucher Berkuota</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Bagikan kode seperti RAMADHAN20 dengan minimal belanja, maks potongan, &amp; batas
                  kuota otomatis divalidasi server.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-rose-50/70 border border-rose-100">
                <Tag className="w-6 h-6 text-rose-600 mb-2" />
                <h3 className="font-bold text-slate-900 text-sm">Otomatis di Kasir &amp; Struk</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Potongan otomatis terdeteksi di Kasir (tetap jalan saat offline) dan tercetak rapi
                  di struk pelanggan.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase">Aktifkan Sekali Bayar</p>
                <p className="text-lg font-black text-slate-900">Modul Promosi, Voucher &amp; Event</p>
              </div>
              <button
                type="button"
                onClick={() => setIsUpgradeModalOpen(true)}
                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-rose-600 text-white text-sm font-bold hover:bg-rose-700 flex items-center justify-center gap-2 shadow-sm"
              >
                <ArrowUpCircle className="w-4 h-4" /> Buka Kunci Add-On Ini
              </button>
            </div>
          </div>
        </div>

        <UpgradeModal
          isOpen={isUpgradeModalOpen}
          onClose={() => setIsUpgradeModalOpen(false)}
          onUnlock={() => {
            const unlocked = Array.from(
              new Set([...(settings.unlockedFeatures || []), 'promo_campaigns'])
            );
            onSaveSettings({ ...settings, unlockedFeatures: unlocked });
          }}
          settings={settings}
          storeName={settings?.storeName}
          featureCode="promo_campaigns"
          featureTitle="Promosi, Voucher & Event"
          featureDescription="Kelola event Ramadhan, promo menu baru, diskon otomatis, dan kode voucher berkuota di Kasir POS, /order, dan /booking."
          featureBenefits={[
            'Banner Event bertema (Ramadhan, Menu Baru, Flash Sale, Happy Hour) di /order & /booking',
            'Harga coret & badge promo otomatis tanpa mengubah harga asli produk',
            'Kode Voucher berkuota dengan syarat minimal belanja & batas maksimal diskon',
            'Promo otomatis tetap berfungsi di Kasir meskipun koneksi internet sedang offline',
          ]}
        />
      </div>
    );
  }

  return (
    <div className="w-full max-w-6xl min-w-0 mx-auto p-3 sm:p-6 lg:p-8 box-border space-y-5">
      {/* Header & Summary */}
      <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-full">
                <Tag className="w-3.5 h-3.5" /> Sinkron: Kasir POS • /order • /booking
              </span>
              {isOfflineMode && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 border border-rose-200">
                  <WifiOff className="w-3 h-3" /> Mode Offline
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-2">
              Promosi, Voucher &amp; Event
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Kelola event Ramadhan, promo menu baru, diskon otomatis, dan kode voucher dengan jadwal otomatis.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isOfflineMode || isLoading}
              onClick={() => fetchPromotions(false)}
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 disabled:opacity-50 flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Segarkan
            </button>
            <button
              type="button"
              disabled={isOfflineMode}
              onClick={() => {
                setFormError(null);
                setIsCreateOpen(true);
              }}
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Buat Promo / Event
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-emerald-50/70 border border-emerald-200/70 rounded-2xl p-3.5">
            <p className="text-[11px] font-semibold text-emerald-700">Promo Aktif Hari Ini</p>
            <p className="text-2xl font-black text-emerald-800 mt-0.5">
              {stats.activeCount}{' '}
              <span className="text-xs font-semibold text-emerald-500">campaign</span>
            </p>
          </div>
          <div className="bg-violet-50/70 border border-violet-200/70 rounded-2xl p-3.5">
            <p className="text-[11px] font-semibold text-violet-700">Voucher Aktif</p>
            <p className="text-2xl font-black text-violet-800 mt-0.5">
              {stats.voucherCount}{' '}
              <span className="text-xs font-semibold text-violet-500">kode</span>
            </p>
          </div>
          <div className="bg-amber-50/70 border border-amber-200/70 rounded-2xl p-3.5">
            <p className="text-[11px] font-semibold text-amber-700">Total Pemakaian</p>
            <p className="text-2xl font-black text-amber-800 mt-0.5">
              {stats.totalUsed}{' '}
              <span className="text-xs font-semibold text-amber-600">transaksi</span>
            </p>
          </div>
          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5">
            <p className="text-[11px] font-semibold text-slate-500">Banner Publik Aktif</p>
            <p className="text-2xl font-black text-slate-900 mt-0.5">
              {stats.bannerCount}{' '}
              <span className="text-xs font-semibold text-slate-400">banner</span>
            </p>
          </div>
        </div>
      </div>

      {/* Offline Banner */}
      {isOfflineMode && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-rose-800 text-xs sm:text-sm flex items-start gap-3">
          <WifiOff className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Mode Offline — Daftar Promo Terakhir Masih Aktif di Kasir</p>
            <p className="text-rose-700 mt-0.5">
              Pembuatan atau perubahan promo baru membutuhkan koneksi internet agar tersinkron ke halaman publik /order dan /booking.
            </p>
          </div>
        </div>
      )}

      {/* Pending SQL Migration Banner */}
      {pendingMigration && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Tabel Supabase `store_promotions` Belum Dibuat</p>
              <p className="text-amber-800 mt-0.5">
                Salin SQL ini dan jalankan sekali di Supabase SQL Editor proyek Possify Anda agar promo &amp; voucher bisa tersimpan.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopySql}
            className="shrink-0 px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 flex items-center justify-center gap-1.5"
          >
            {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedSql ? 'SQL Tersalin' : 'Salin SQL'}
          </button>
        </div>
      )}

      {/* Feedback & Errors */}
      {notice && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-emerald-800 text-xs sm:text-sm font-medium flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-rose-700 text-xs sm:text-sm font-medium flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'all', label: `Semua (${promotions.length})` },
          { id: 'active', label: `Aktif (${promotions.filter((p) => p.isActive).length})` },
          { id: 'voucher', label: `Voucher (${promotions.filter((p) => p.mode === 'voucher').length})` },
          { id: 'auto', label: `Diskon Otomatis (${promotions.filter((p) => p.mode !== 'voucher').length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterTab(tab.id as any)}
            className={`px-3.5 py-2 rounded-full text-xs font-bold border transition-colors ${
              filterTab === tab.id
                ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Promo Cards */}
      {isLoading && promotions.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center text-slate-400">
          <Loader2 className="w-7 h-7 animate-spin text-rose-600 mx-auto mb-2" />
          <p className="text-sm font-medium">Memuat daftar promosi...</p>
        </div>
      ) : filteredPromotions.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
            <Tag className="w-6 h-6" />
          </div>
          <p className="text-sm font-bold text-slate-800">Belum Ada Campaign Promosi</p>
          <p className="text-xs text-slate-500 mt-1">
            Klik <strong>+ Buat Promo / Event</strong> untuk membuat event Ramadhan, promo menu baru, atau kode voucher.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredPromotions.map((p) => {
            const theme = THEME_STYLES[p.theme] || THEME_STYLES.ramadhan;
            const isLiveToday = isPromoActiveToday(p, todayStr);
            const discLabel =
              p.discountType === 'percent'
                ? `Diskon ${p.discountValue}%${p.maxDiscount > 0 ? ` (Maks ${formatCurrency(p.maxDiscount)})` : ''}`
                : `Potongan ${formatCurrency(p.discountValue)}`;
            const isBusy = updatingId === p.id;

            return (
              <div
                key={p.id}
                className={`bg-white rounded-3xl border border-slate-200/90 overflow-hidden shadow-sm flex flex-col justify-between transition-opacity ${
                  p.isActive ? '' : 'opacity-65'
                }`}
              >
                <div>
                  <div
                    className={`bg-gradient-to-r ${theme.gradient} text-white px-5 py-4 flex items-start justify-between gap-3`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-white/20">
                          {p.badgeLabel}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-black/20">
                          {discLabel}
                        </span>
                        {p.voucherCode && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-400 text-slate-950">
                            Kode: {p.voucherCode}
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm sm:text-base font-extrabold leading-snug">
                        {p.title}
                      </h3>
                    </div>

                    <label className="inline-flex items-center gap-1.5 cursor-pointer shrink-0 pt-1">
                      <input
                        type="checkbox"
                        disabled={isOfflineMode || isBusy}
                        checked={p.isActive}
                        onChange={() => handleToggleActive(p)}
                        className="w-4 h-4 accent-emerald-400"
                      />
                    </label>
                  </div>

                  <div className="p-4 space-y-2.5 text-xs">
                    {p.description && <p className="text-slate-600">{p.description}</p>}
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                        <Calendar className="w-3 h-3" /> {p.startDate} s/d {p.endDate}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 font-semibold">
                        🎯 {getTargetLabel(p)}
                      </span>
                      {p.minOrder > 0 && (
                        <span className="px-2 py-0.5 rounded-lg bg-amber-50 text-amber-800 font-semibold">
                          Min. {formatCurrency(p.minOrder)}
                        </span>
                      )}
                      {p.showBanner && (
                        <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 font-semibold">
                          🖼️ Banner Publik
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-lg bg-violet-50 text-violet-700 font-semibold">
                        📊 Terpakai: {p.usedCount}
                        {p.quota ? `/${p.quota}` : 'x'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="px-4 py-3 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span
                    className={`font-bold ${
                      isLiveToday
                        ? 'text-emerald-700'
                        : p.isActive
                        ? 'text-amber-700'
                        : 'text-slate-400'
                    }`}
                  >
                    {isLiveToday
                      ? '● Aktif Berjalan Hari Ini'
                      : p.isActive
                      ? '⏳ Terjadwal / Berakhir / Kuota Penuh'
                      : '○ Nonaktif'}
                  </span>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setWaTargetPromo(p)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-2xs transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> Info ke WA
                    </button>
                    <button
                      type="button"
                      disabled={isOfflineMode || isBusy}
                      onClick={() => handleDeletePromo(p)}
                      className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-700 font-bold disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Hapus
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Promo Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 w-full max-w-lg shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <h2 className="text-base font-extrabold text-slate-900">Buat Promo / Event Baru</h2>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleCreateSubmit}
              className="p-5 space-y-3.5 overflow-y-auto text-xs"
            >
              <div>
                <label className="block font-bold text-slate-600 mb-1">
                  Judul Promo / Nama Event *
                </label>
                <input
                  type="text"
                  required
                  value={fTitle}
                  onChange={(e) => setFTitle(e.target.value)}
                  placeholder="Contoh: Spesial Event Ramadhan — Diskon 20%"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1">
                  Deskripsi Singkat Banner
                </label>
                <input
                  type="text"
                  value={fDesc}
                  onChange={(e) => setFDesc(e.target.value)}
                  placeholder="Contoh: Nikmati potongan spesial untuk paket bukber bersama keluarga!"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Mekanisme Promo</label>
                  <select
                    value={fMode}
                    onChange={(e) => {
                      const nextMode = e.target.value as PromoMode;
                      setFMode(nextMode);
                      if (nextMode === 'new_menu') {
                        setFTheme('new_menu');
                        setFBadgeLabel('✨ MENU BARU');
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                  >
                    <option value="auto">Diskon Otomatis (Tanpa Kode)</option>
                    <option value="voucher">Kode Voucher / Kupon</option>
                    <option value="new_menu">Highlight Menu Baru</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Tema Banner</label>
                  <select
                    value={fTheme}
                    onChange={(e) => setFTheme(e.target.value as PromoBannerTheme)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                  >
                    {(Object.keys(THEME_STYLES) as PromoBannerTheme[]).map((k) => (
                      <option key={k} value={k}>
                        {THEME_STYLES[k].emoji} {THEME_STYLES[k].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {fMode === 'voucher' && (
                <div className="grid grid-cols-2 gap-3 bg-violet-50/70 border border-violet-200 p-3 rounded-2xl">
                  <div>
                    <label className="block font-bold text-violet-900 mb-1">Kode Voucher *</label>
                    <input
                      type="text"
                      required
                      value={fVoucherCode}
                      onChange={(e) => setFVoucherCode(e.target.value.toUpperCase())}
                      placeholder="RAMADHAN20"
                      className="w-full px-3 py-1.5 rounded-lg border border-violet-200 bg-white uppercase font-black"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-violet-900 mb-1">
                      Batas Kuota (Opsional)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={fQuota}
                      onChange={(e) => setFQuota(e.target.value)}
                      placeholder="Kosong = Unlimited"
                      className="w-full px-3 py-1.5 rounded-lg border border-violet-200 bg-white font-bold"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Tipe Potongan</label>
                  <select
                    value={fDiscountType}
                    onChange={(e) => setFDiscountType(e.target.value as PromoDiscountType)}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                  >
                    <option value="percent">Persen (%)</option>
                    <option value="fixed">Nominal (Rp)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Nilai *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={fDiscountValue}
                    onChange={(e) => setFDiscountValue(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Min. Belanja</label>
                  <input
                    type="number"
                    min={0}
                    step={5000}
                    value={fMinOrder}
                    onChange={(e) => setFMinOrder(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold"
                  />
                </div>
              </div>

              {fDiscountType === 'percent' && (
                <div>
                  <label className="block font-bold text-slate-600 mb-1">
                    Maksimal Potongan (Rp, 0 = Tanpa Batas)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={5000}
                    value={fMaxDiscount}
                    onChange={(e) => setFMaxDiscount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Berlaku Untuk</label>
                  <select
                    value={fTargetScope}
                    onChange={(e) => {
                      setFTargetScope(e.target.value as PromoTargetScope);
                      setFTargetValue('');
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                  >
                    <option value="all">Semua Menu</option>
                    <option value="category">Kategori Tertentu</option>
                    <option value="product">Menu Tertentu</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-600 mb-1">Label Badge</label>
                  <input
                    type="text"
                    value={fBadgeLabel}
                    onChange={(e) => setFBadgeLabel(e.target.value)}
                    placeholder="🌙 RAMADHAN / ✨ BARU"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold"
                  />
                </div>
              </div>

              {fTargetScope === 'category' && (
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Pilih Kategori *</label>
                  <select
                    required
                    value={fTargetValue}
                    onChange={(e) => setFTargetValue(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                  >
                    <option value="">-- Pilih Kategori --</option>
                    {productCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {fTargetScope === 'product' && (
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Pilih Menu *</label>
                  <select
                    required
                    value={fTargetValue}
                    onChange={(e) => setFTargetValue(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                  >
                    <option value="">-- Pilih Menu --</option>
                    {products.map((prod) => (
                      <option key={prod.id} value={prod.id}>
                        {prod.name} ({formatCurrency(prod.sellPrice)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Tanggal Mulai</label>
                  <input
                    type="date"
                    value={fStartDate}
                    onChange={(e) => setFStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Tanggal Berakhir</label>
                  <input
                    type="date"
                    value={fEndDate}
                    onChange={(e) => setFEndDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div>
                  <p className="font-bold text-slate-900">Tampilkan Banner di /order &amp; /booking</p>
                  <p className="text-[11px] text-slate-500">
                    Muncul mencolok di bagian atas menu publik untuk menarik perhatian pelanggan.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={fShowBanner}
                  onChange={(e) => setFShowBanner(e.target.checked)}
                  className="w-4 h-4 accent-rose-600"
                />
              </label>

              {formError && (
                <p className="text-xs text-rose-600 font-medium bg-rose-50 p-2.5 rounded-xl">
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-bold hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold flex items-center gap-1.5"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Simpan &amp; Aktifkan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PromoWaModal
        isOpen={Boolean(waTargetPromo)}
        onClose={() => setWaTargetPromo(null)}
        promotion={waTargetPromo}
        storeId={activeStoreId}
        storeName={settings?.storeName || 'Possify Toko'}
        isOffline={isOfflineMode}
      />
    </div>
  );
};
