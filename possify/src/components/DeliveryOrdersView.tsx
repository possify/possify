'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Flame,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  Phone,
  QrCode,
  RefreshCw,
  Save,
  Settings2,
  Sparkles,
  Truck,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type {
  AuthUser,
  DeliveryFulfillmentStatus,
  DeliveryOrder,
  StoreSettings,
} from '../types/pos';
import { formatCurrency } from '../utils/format';
import { UpgradeModal } from './UpgradeModal';

interface DeliveryOrdersViewProps {
  settings: StoreSettings;
  onSaveSettings: (settings: StoreSettings) => void | Promise<any>;
  storeId?: string;
  currentUser?: AuthUser | null;
  isOffline?: boolean;
}

const DELIVERY_MIGRATION_SQL = `-- Jalankan di Supabase SQL Editor proyek CentPOS Anda (Opsional untuk kolom native Delivery)
ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS enable_home_delivery BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS delivery_flat_fee NUMERIC DEFAULT 8000,
  ADD COLUMN IF NOT EXISTS delivery_free_min_order NUMERIC DEFAULT 50000,
  ADD COLUMN IF NOT EXISTS delivery_allow_cod BOOLEAN DEFAULT true;

ALTER TABLE public.table_orders
  ADD COLUMN IF NOT EXISTS order_type TEXT NOT NULL DEFAULT 'dine_in',
  ADD COLUMN IF NOT EXISTS customer_phone TEXT,
  ADD COLUMN IF NOT EXISTS delivery_address TEXT,
  ADD COLUMN IF NOT EXISTS delivery_fee NUMERIC NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS delivery_lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS delivery_lng DOUBLE PRECISION;`;

function normalizeIndonesianPhoneForWa(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('62')) return digits;
  return `62${digits}`;
}

export const DeliveryOrdersView: React.FC<DeliveryOrdersViewProps> = ({
  settings,
  onSaveSettings,
  storeId,
  currentUser,
  isOffline = false,
}) => {
  const activeStoreId = storeId || 'default-store';
  const isOwner = currentUser?.role !== 'cashier';
  const isUnlocked = Boolean(settings?.unlockedFeatures?.includes('home_delivery'));

  const [isDeviceOnline, setIsDeviceOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isServerUnreachable, setIsServerUnreachable] = useState<boolean>(false);

  useEffect(() => {
    const handleOnline = () => {
      setIsDeviceOnline(true);
      setIsServerUnreachable(false);
    };
    const handleOffline = () => {
      setIsDeviceOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const isOfflineMode = Boolean(isOffline || !isDeviceOnline || isServerUnreachable);

  const [formData, setFormData] = useState<StoreSettings>(() => ({
    ...settings,
    enableHomeDelivery: settings.enableHomeDelivery ?? true,
    deliveryFlatFee: settings.deliveryFlatFee ?? 8000,
    deliveryFreeMinOrder: settings.deliveryFreeMinOrder ?? 50000,
    deliveryAllowCod: settings.deliveryAllowCod ?? true,
  }));

  const [orders, setOrders] = useState<DeliveryOrder[]>([]);
  const [filterStatus, setFilterStatus] = useState<'active' | 'all' | 'completed'>('active');
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pendingMigration, setPendingMigration] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setFormData((prev) => ({
      ...settings,
      enableHomeDelivery: settings.enableHomeDelivery ?? prev.enableHomeDelivery ?? true,
      deliveryFlatFee: settings.deliveryFlatFee ?? prev.deliveryFlatFee ?? 8000,
      deliveryFreeMinOrder: settings.deliveryFreeMinOrder ?? prev.deliveryFreeMinOrder ?? 50000,
      deliveryAllowCod: settings.deliveryAllowCod ?? prev.deliveryAllowCod ?? true,
    }));
  }, [settings]);

  const deliveryUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://centpos.vercel.app';
    return `${origin}/order?storeId=${encodeURIComponent(activeStoreId)}&mode=delivery`;
  }, [activeStoreId]);

  useEffect(() => {
    if (!isUnlocked || !deliveryUrl) return;
    let active = true;
    QRCode.toDataURL(deliveryUrl, {
      width: 220,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isUnlocked, deliveryUrl]);

  const fetchDeliveryOrders = useCallback(
    async (silent = false) => {
      if (!isUnlocked) return;
      if (!silent) setIsLoadingOrders(true);
      try {
        const res = await fetch(
          `/api/order/delivery?storeId=${encodeURIComponent(activeStoreId)}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        setIsServerUnreachable(false);
        const data = await res.json().catch(() => ({}));
        if (Array.isArray(data.orders)) {
          setOrders(data.orders);
        }
      } catch {
        setIsServerUnreachable(true);
      } finally {
        if (!silent) setIsLoadingOrders(false);
      }
    },
    [activeStoreId, isUnlocked]
  );

  // Langsung segarkan data saat perangkat kembali online
  useEffect(() => {
    if (isUnlocked && isDeviceOnline) {
      void fetchDeliveryOrders(true);
    }
  }, [isUnlocked, isDeviceOnline, fetchDeliveryOrders]);

  useEffect(() => {
    if (!isUnlocked) return;
    void fetchDeliveryOrders(false);
    const interval = setInterval(() => {
      void fetchDeliveryOrders(true);
    }, 6000);
    return () => clearInterval(interval);
  }, [isUnlocked, fetchDeliveryOrders]);

  const handleUpdateOrderStatus = async (
    orderId: string,
    nextStatus: DeliveryFulfillmentStatus
  ) => {
    setUpdatingOrderId(orderId);
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              fulfillmentStatus: nextStatus,
              ...(nextStatus === 'completed' && o.paymentMethod === 'cod'
                ? { paymentStatus: 'paid' as const }
                : {}),
            }
          : o
      )
    );
    try {
      const res = await fetch('/api/order/delivery', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          storeId: activeStoreId,
          fulfillmentStatus: nextStatus,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.order) {
        setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order : o)));
      } else {
        void fetchDeliveryOrders(true);
      }
    } catch {
      void fetchDeliveryOrders(true);
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleSaveDeliverySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextSettings: StoreSettings = {
      ...formData,
      enableHomeDelivery: Boolean(formData.enableHomeDelivery),
      deliveryFlatFee: Math.max(0, Number(formData.deliveryFlatFee ?? 8000)),
      deliveryFreeMinOrder: Math.max(0, Number(formData.deliveryFreeMinOrder ?? 50000)),
      deliveryAllowCod: Boolean(formData.deliveryAllowCod),
    };

    setFormData(nextSettings);
    setIsSaving(true);
    setSaveError(null);
    setIsSaved(false);

    try {
      onSaveSettings(nextSettings);
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...nextSettings, storeId: activeStoreId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Gagal menyimpan pengaturan Home Delivery.');
      }
      if (data?.deliveryPendingMigration) {
        setPendingMigration(true);
      }
      setIsSaved(true);
      setTimeout(() => setIsSaved(false), 2500);
    } catch (err: any) {
      setSaveError(err?.message || 'Gagal menyimpan pengaturan.');
    } finally {
      setIsSaving(false);
    }
  };

  const buildWaChatUrl = (order: DeliveryOrder): string => {
    const waNum = normalizeIndonesianPhoneForWa(order.customerPhone);
    const statusMsg =
      order.fulfillmentStatus === 'delivering'
        ? `sedang diantar kurir ke ${order.deliveryAddress}. Mohon ditunggu ya!`
        : order.fulfillmentStatus === 'cooking'
        ? `sedang dimasak di dapur dan akan segera dikirim ke alamat Anda.`
        : order.fulfillmentStatus === 'completed'
        ? `telah tiba dan selesai. Terima kasih sudah memesan di ${settings.storeName}!`
        : `telah kami terima dan sedang kami proses.`;

    const text = `Halo Kak ${order.customerName}, pesanan Delivery #${order.orderNumber} (${formatCurrency(
      order.totalAmount
    )}) dari ${settings.storeName} ${statusMsg}`;
    return `https://wa.me/${waNum}?text=${encodeURIComponent(text)}`;
  };

  const buildMapsUrl = (order: DeliveryOrder): string => {
    if (typeof order.deliveryLat === 'number' && typeof order.deliveryLng === 'number') {
      return `https://www.google.com/maps?q=${order.deliveryLat},${order.deliveryLng}`;
    }
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      order.deliveryAddress || ''
    )}`;
  };

  const filteredOrders = useMemo(() => {
    if (filterStatus === 'active') {
      return orders.filter(
        (o) => o.fulfillmentStatus !== 'completed' && o.fulfillmentStatus !== 'cancelled'
      );
    }
    if (filterStatus === 'completed') {
      return orders.filter(
        (o) => o.fulfillmentStatus === 'completed' || o.fulfillmentStatus === 'cancelled'
      );
    }
    return orders;
  }, [orders, filterStatus]);

  const activeCount = orders.filter(
    (o) => o.fulfillmentStatus !== 'completed' && o.fulfillmentStatus !== 'cancelled'
  ).length;
  const completedCount = orders.filter((o) => o.fulfillmentStatus === 'completed').length;

  // =========================================================================
  // ADD-ON LOCK SCREEN
  // =========================================================================
  if (!isUnlocked) {
    return (
      <div className="w-full max-w-3xl min-w-0 mx-auto p-3 sm:p-6 lg:p-8 box-border">
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 text-center space-y-5">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-purple-50 border border-purple-200 flex items-center justify-center text-purple-600">
            <Lock className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-50 text-purple-700 border border-purple-200 text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Fitur Add-On Premium</span>
            </span>
            <h2 className="text-xl font-extrabold text-slate-900">
              Pesan dari Rumah (Home Delivery)
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 max-w-lg mx-auto leading-relaxed">
              Terima pesanan antar langsung dari rumah pelanggan melalui 1 link toko di Instagram, WhatsApp, &amp; Google Maps — lengkap dengan ongkir otomatis, GPS alamat, pelacakan kurir, dan integrasi KDS tanpa mengganggu Denah Meja.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-left max-w-md mx-auto space-y-2.5 text-xs text-slate-700">
            <div className="flex items-start gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong>Link Pesan Online (`/order?mode=delivery`)</strong> siap pasang di Bio IG, WA, &amp; Google Maps (tanpa Dine-In agar Denah Meja tetap aman)
              </span>
            </div>
            <div className="flex items-start gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong>Ongkir Flat &amp; Promo Gratis Ongkir</strong> otomatis + form Alamat, No. WA, &amp; Pin Lokasi GPS
              </span>
            </div>
            <div className="flex items-start gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong>Bayar Online (Midtrans) atau COD Kurir</strong> (dapat diatur on/off oleh Owner) + omset masuk Laporan Penjualan
              </span>
            </div>
            <div className="flex items-start gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong>Pelacakan Status 4 Tahap</strong> di HP pelanggan + tombol <strong>1-Klik Chat WA</strong> &amp; tiket khusus <code>DELIVERY</code> di Layar Dapur (KDS)
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsUpgradeModalOpen(true)}
            className="inline-flex items-center gap-2 px-6 py-3 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-sm font-bold shadow-md transition-all active:scale-95"
          >
            <ArrowUpCircle className="w-4 h-4" />
            <span>Aktifkan Add-On Home Delivery</span>
          </button>
        </div>

        <UpgradeModal
          isOpen={isUpgradeModalOpen}
          onClose={() => setIsUpgradeModalOpen(false)}
          onUnlock={() => {
            const currentFeatures = Array.isArray(settings.unlockedFeatures)
              ? settings.unlockedFeatures
              : [];
            const nextUnlocked = Array.from(new Set([...currentFeatures, 'home_delivery']));
            onSaveSettings({
              ...settings,
              unlockedFeatures: nextUnlocked,
              enableHomeDelivery: true,
              deliveryFlatFee: settings.deliveryFlatFee ?? 8000,
              deliveryFreeMinOrder: settings.deliveryFreeMinOrder ?? 50000,
              deliveryAllowCod: settings.deliveryAllowCod ?? true,
            });
          }}
          settings={settings}
          storeName={settings.storeName}
          featureCode="home_delivery"
          featureTitle="Pesan dari Rumah (Home Delivery)"
          featureDescription="Terima pesanan antar langsung dari rumah pelanggan via link toko (IG/WA) dengan ongkir flat, gratis ongkir otomatis, pelacakan kurir, & integrasi KDS."
          featureBenefits={[
            '1 Link Pesan dari Rumah (Delivery & Pickup) siap pasang di Bio IG / WhatsApp',
            'Form Alamat Lengkap, Nomor WA, Pin Lokasi GPS, & Ongkir Flat / Gratis Ongkir',
            'Dukung Pembayaran Online (Midtrans) maupun COD Kurir (bisa di-nonaktifkan Owner)',
            'Panel Pesanan Delivery live + 1-Klik Chat WA + Pelacakan Real-Time di HP Pelanggan',
          ]}
        />
      </div>
    );
  }

  // =========================================================================
  // DASHBOARD PESANAN DELIVERY + PENGATURAN OWNER
  // =========================================================================
  return (
    <div className="w-full max-w-6xl min-w-0 mx-auto p-3 sm:p-6 lg:p-8 space-y-5 pb-20 box-border">
      {/* Header */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-purple-600 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-purple-200 shrink-0">
            <Truck className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">
                Pesanan Delivery (Dari Rumah)
              </h1>
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                ADD-ON AKTIF
              </span>
              {isOfflineMode && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-100 border border-rose-300 text-rose-800 text-[10px] font-extrabold animate-pulse">
                  <WifiOff className="w-3 h-3" />
                  <span>OFFLINE</span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Pantau pesanan antar dari rumah pelanggan, hubungi via WA, &amp; update status kurir secara real-time.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => void fetchDeliveryOrders(false)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingOrders ? 'animate-spin' : ''}`} />
            <span>{isOfflineMode ? 'Coba Sambung Ulang' : 'Segarkan'}</span>
          </button>

          <a
            href={deliveryUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-xs transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Buka Link Delivery</span>
          </a>
        </div>
      </div>

      {/* Offline Mode Alert Banner */}
      {isOfflineMode && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-950 shadow-2xs">
          <div className="flex items-start gap-2.5">
            <WifiOff className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold text-rose-900">
                Mode Offline — Layanan Delivery &amp; Update Status Dijeda
              </p>
              <p className="text-rose-800 mt-0.5 leading-snug">
                Perangkat kasir tidak terhubung ke internet. Pesanan baru dari rumah sementara ditutup otomatis bagi pelanggan, dan tombol ubah status kurir / simpan pengaturan dinonaktifkan hingga internet kembali normal.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void fetchDeliveryOrders(false)}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] shrink-0 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingOrders ? 'animate-spin' : ''}`} />
            <span>Cek Koneksi</span>
          </button>
        </div>
      )}

      {/* Pending Migration Banner */}
      {pendingMigration && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-wrap items-start justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 flex-1 min-w-[220px] text-amber-900">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Kolom Delivery belum ditambahkan di Supabase (Tetap Bisa Jalan)</p>
              <p className="text-amber-800 mt-0.5">
                Pesanan Delivery tetap berjalan dengan mode kompatibilitas, namun disarankan menjalankan SQL migrasi{' '}
                <code className="bg-amber-100 px-1 rounded">20261201020000_add_home_delivery.sql</code> di Supabase SQL Editor agar pengaturan ongkir tersimpan di cloud.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(DELIVERY_MIGRATION_SQL);
              setCopiedSql(true);
              setTimeout(() => setCopiedSql(false), 2000);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0"
          >
            {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedSql ? 'SQL Tersalin!' : 'Salin SQL'}</span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: LIVE DELIVERY ORDERS */}
        <div className={`${isOwner ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-4 min-w-0`}>
          {/* Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs">
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setFilterStatus('active')}
                className={`px-3 py-1.5 rounded-xl transition-all ${
                  filterStatus === 'active'
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Aktif ({activeCount})
              </button>
              <button
                type="button"
                onClick={() => setFilterStatus('completed')}
                className={`px-3 py-1.5 rounded-xl transition-all ${
                  filterStatus === 'completed'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Selesai ({completedCount})
              </button>
              <button
                type="button"
                onClick={() => setFilterStatus('all')}
                className={`px-3 py-1.5 rounded-xl transition-all ${
                  filterStatus === 'all'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Semua ({orders.length})
              </button>
            </div>
            <span className="text-[11px] text-slate-400 font-medium px-1">
              Auto-refresh tiap 6 detik
            </span>
          </div>

          {/* Orders List */}
          {filteredOrders.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-2.5">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-purple-50 text-purple-400 flex items-center justify-center">
                <Truck className="w-7 h-7" />
              </div>
              <p className="text-sm font-extrabold text-slate-700">
                {filterStatus === 'active'
                  ? 'Belum ada pesanan Delivery aktif saat ini'
                  : 'Belum ada riwayat pesanan Delivery'}
              </p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Bagikan <strong>Link Pesan Delivery</strong> di samping ke Bio Instagram, WhatsApp, atau Google Maps agar pelanggan bisa langsung memesan dari rumah.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {filteredOrders.map((order) => {
                const isBusy = updatingOrderId === order.id;
                const minsAgo = Math.max(
                  0,
                  Math.floor((nowMs - new Date(order.createdAt).getTime()) / 60000)
                );

                const statusBadge =
                  order.fulfillmentStatus === 'completed'
                    ? { cls: 'bg-emerald-600 text-white', label: 'SELESAI' }
                    : order.fulfillmentStatus === 'cancelled'
                    ? { cls: 'bg-rose-600 text-white', label: 'DIBATALKAN' }
                    : order.fulfillmentStatus === 'delivering'
                    ? { cls: 'bg-indigo-600 text-white', label: 'DIANTAR KURIR' }
                    : order.fulfillmentStatus === 'cooking'
                    ? { cls: 'bg-orange-500 text-white', label: 'DIMASAK DAPUR' }
                    : { cls: 'bg-sky-600 text-white', label: 'PESANAN BARU' };

                return (
                  <div
                    key={order.id}
                    className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3.5"
                  >
                    {/* Top Row */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-extrabold text-slate-900">
                            🛵 {order.customerName}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${statusBadge.cls}`}
                          >
                            {statusBadge.label}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              order.paymentStatus === 'paid'
                                ? 'bg-emerald-100 text-emerald-800'
                                : order.paymentMethod === 'cod'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {order.paymentStatus === 'paid'
                              ? '✓ Lunas Online'
                              : order.paymentMethod === 'cod'
                              ? '💵 COD Kurir'
                              : '⏳ Menunggu Bayar Online'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5 text-[11px] text-slate-500 mt-1 flex-wrap font-mono">
                          <span>#{order.orderNumber}</span>
                          {order.customerPhone && (
                            <span className="inline-flex items-center gap-1 font-sans font-semibold text-slate-700">
                              <Phone className="w-3 h-3 text-emerald-600" />
                              {order.customerPhone}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 font-sans">
                            <Clock className="w-3 h-3" />
                            {minsAgo === 0 ? 'Baru saja' : `${minsAgo} mnt lalu`}
                          </span>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-base font-extrabold text-emerald-700">
                          {formatCurrency(order.totalAmount)}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {order.deliveryFee > 0
                            ? `Termasuk ongkir ${formatCurrency(order.deliveryFee)}`
                            : 'Gratis Ongkir'}
                        </div>
                      </div>
                    </div>

                    {/* Alamat & GPS */}
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-slate-800 leading-snug">
                          <span className="font-bold text-slate-900">📍 Alamat: </span>
                          {order.deliveryAddress || '-'}
                        </div>
                        {order.deliveryAddress && (
                          <a
                            href={buildMapsUrl(order)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-emerald-50 border border-slate-200 text-emerald-700 text-[10px] font-bold shrink-0"
                          >
                            <MapPin className="w-3 h-3" />
                            <span>Maps</span>
                          </a>
                        )}
                      </div>
                      {order.note && (
                        <div className="text-amber-800 text-[11px] font-semibold">
                          📝 Catatan: {order.note}
                        </div>
                      )}
                    </div>

                    {/* Items */}
                    <div className="flex flex-wrap gap-1.5 text-xs">
                      {order.items.map((it, idx) => (
                        <span
                          key={`${it.productId}-${idx}`}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 font-semibold"
                        >
                          {it.quantity}× {it.productName}
                        </span>
                      ))}
                    </div>

                    {/* Action Footer */}
                    <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {order.customerPhone && (
                          <a
                            href={buildWaChatUrl(order)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold transition-colors"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Chat WA Pelanggan</span>
                          </a>
                        )}

                        {order.fulfillmentStatus !== 'completed' &&
                          order.fulfillmentStatus !== 'cancelled' && (
                            <button
                              type="button"
                              disabled={isBusy || isOfflineMode}
                              title={isOfflineMode ? 'Mode offline — tidak dapat membatalkan pesanan' : undefined}
                              onClick={() => void handleUpdateOrderStatus(order.id, 'cancelled')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-rose-600 hover:bg-rose-50 text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Batalkan</span>
                            </button>
                          )}
                      </div>

                      <div className="flex items-center gap-2">
                        {order.fulfillmentStatus === 'new' && (
                          <button
                            type="button"
                            disabled={isBusy || isOfflineMode}
                            title={isOfflineMode ? 'Mode offline — tunggu internet kembali untuk ubah status' : undefined}
                            onClick={() => void handleUpdateOrderStatus(order.id, 'cooking')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold shadow-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Flame className="w-3.5 h-3.5" />
                            <span>Mulai Masak</span>
                          </button>
                        )}

                        {(order.fulfillmentStatus === 'new' ||
                          order.fulfillmentStatus === 'cooking') && (
                          <button
                            type="button"
                            disabled={isBusy || isOfflineMode}
                            title={isOfflineMode ? 'Mode offline — tunggu internet kembali untuk ubah status' : undefined}
                            onClick={() => void handleUpdateOrderStatus(order.id, 'delivering')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>Kirim via Kurir</span>
                          </button>
                        )}

                        {order.fulfillmentStatus === 'delivering' && (
                          <button
                            type="button"
                            disabled={isBusy || isOfflineMode}
                            title={isOfflineMode ? 'Mode offline — tunggu internet kembali untuk menyelesaikan pesanan' : undefined}
                            onClick={() => void handleUpdateOrderStatus(order.id, 'completed')}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              {order.paymentMethod === 'cod'
                                ? 'Selesai & Terima COD'
                                : 'Tandai Selesai'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: OWNER DELIVERY SETTINGS & SHARE LINK */}
        {isOwner && (
          <div className="lg:col-span-4 space-y-4 min-w-0">
            {/* Share Link & QR Delivery */}
            <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-3.5">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-purple-600" />
                <h2 className="text-sm font-extrabold text-slate-900">Link &amp; QR Pesan dari Rumah</h2>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Pasang link ini di <strong>Bio Instagram, WhatsApp Business, atau Google Maps</strong>. Pelanggan bisa memilih <em>Delivery</em> atau <em>Pickup</em> tanpa menyentuh Denah Meja.
              </p>

              <div className="flex justify-center p-3 rounded-2xl bg-slate-50 border border-slate-200">
                {qrDataUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={qrDataUrl}
                    alt="QR Home Delivery"
                    className="w-36 h-36 rounded-xl bg-white p-1.5 border border-slate-200"
                  />
                ) : (
                  <div className="w-36 h-36 flex items-center justify-center text-slate-300">
                    <Loader2 className="w-5 h-5 animate-spin" />
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl p-1.5">
                <input
                  type="text"
                  readOnly
                  value={deliveryUrl}
                  className="flex-1 min-w-0 bg-transparent text-[11px] font-mono text-slate-600 px-2 focus:outline-none truncate"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(deliveryUrl);
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold shrink-0"
                >
                  {copiedLink ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedLink ? 'Tersalin' : 'Salin'}</span>
                </button>
              </div>
            </div>

            {/* Settings Form */}
            <form
              onSubmit={handleSaveDeliverySettings}
              className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-4 text-xs"
            >
              <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
                <Settings2 className="w-4 h-4 text-purple-600" />
                <h2 className="text-sm font-extrabold text-slate-900">Pengaturan Delivery</h2>
              </div>

              <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <span className="font-bold text-slate-800">Aktifkan Layanan Delivery</span>
                <input
                  type="checkbox"
                  checked={formData.enableHomeDelivery ?? true}
                  onChange={(e) =>
                    setFormData({ ...formData, enableHomeDelivery: e.target.checked })
                  }
                  className="w-4 h-4 accent-purple-600"
                />
              </label>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Ongkir Flat (Rp)</label>
                <input
                  type="number"
                  min={0}
                  step={500}
                  value={formData.deliveryFlatFee ?? 8000}
                  onChange={(e) =>
                    setFormData({ ...formData, deliveryFlatFee: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Gratis Ongkir Min. Belanja (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  step={5000}
                  value={formData.deliveryFreeMinOrder ?? 50000}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      deliveryFreeMinOrder: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold text-slate-900"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Isi 0 jika tidak ingin mengaktifkan promo gratis ongkir.
                </p>
              </div>

              <label className="flex items-start justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div>
                  <div className="font-bold text-slate-800">Izinkan Bayar di Tempat (COD)</div>
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    Matikan jika ingin wajib bayar online di awal (anti order fiktif).
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={formData.deliveryAllowCod ?? true}
                  onChange={(e) =>
                    setFormData({ ...formData, deliveryAllowCod: e.target.checked })
                  }
                  className="w-4 h-4 mt-0.5 accent-purple-600 shrink-0"
                />
              </label>

              {saveError && <p className="text-rose-600 font-semibold">{saveError}</p>}
              {isSaved && (
                <p className="text-emerald-600 font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" /> Pengaturan Delivery tersimpan!
                </p>
              )}

              <button
                type="submit"
                disabled={isSaving || isOfflineMode}
                title={isOfflineMode ? 'Mode offline — sambungkan internet untuk menyimpan pengaturan ke cloud' : undefined}
                className="w-full py-2.5 px-4 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold shadow-xs flex items-center justify-center gap-2 transition-all active:scale-95"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>{isOfflineMode ? 'Offline — Tidak Dapat Menyimpan' : 'Simpan Pengaturan Delivery'}</span>
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
