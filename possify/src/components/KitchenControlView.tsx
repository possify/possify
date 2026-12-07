'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  KeyRound,
  Loader2,
  Lock,
  Monitor,
  QrCode,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';
import type { KitchenOrder, StoreSettings } from '../types/pos';
import { UpgradeModal } from './UpgradeModal';

interface KitchenControlViewProps {
  settings: StoreSettings;
  onSaveSettings: (settings: StoreSettings) => void | Promise<any>;
  storeId?: string;
}

const KDS_MIGRATION_SQL = `-- Jalankan di Supabase SQL Editor proyek CentPOS Anda
CREATE TABLE IF NOT EXISTS public.kitchen_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id TEXT NOT NULL,
  order_number TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'POS',
  table_name TEXT NOT NULL DEFAULT 'Takeaway',
  customer_name TEXT,
  note TEXT,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at TIMESTAMPTZ,
  ready_at TIMESTAMPTZ,
  served_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kitchen_orders_store_status
  ON public.kitchen_orders (store_id, status, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_kitchen_orders_store_created
  ON public.kitchen_orders (store_id, created_at DESC);

ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS kds_pin TEXT DEFAULT '1234',
  ADD COLUMN IF NOT EXISTS kds_token TEXT,
  ADD COLUMN IF NOT EXISTS kds_auto_send_pos BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS kds_sla_warning_min INTEGER DEFAULT 10,
  ADD COLUMN IF NOT EXISTS kds_sla_danger_min INTEGER DEFAULT 15;`;

function generateRandomKdsToken(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = 'KDS-';
  for (let i = 0; i < 10; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

export const KitchenControlView: React.FC<KitchenControlViewProps> = ({
  settings,
  onSaveSettings,
  storeId,
}) => {
  const activeStoreId = storeId || 'default-store';
  const isUnlocked = Boolean(settings?.unlockedFeatures?.includes('kitchen_display'));

  const [formData, setFormData] = useState<StoreSettings>(() => ({
    ...settings,
    kdsPin: settings.kdsPin || '1234',
    kdsToken: settings.kdsToken || generateRandomKdsToken(),
    kdsAutoSendPos: settings.kdsAutoSendPos ?? true,
    kdsSlaWarningMinutes: settings.kdsSlaWarningMinutes ?? 10,
    kdsSlaDangerMinutes: settings.kdsSlaDangerMinutes ?? 15,
  }));

  const [showPin, setShowPin] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pendingMigration, setPendingMigration] = useState(false);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);

  // Live Monitor Dapur
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [testNotice, setTestNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setFormData((prev) => ({
      ...settings,
      kdsPin: settings.kdsPin || prev.kdsPin || '1234',
      kdsToken: settings.kdsToken || prev.kdsToken || generateRandomKdsToken(),
      kdsAutoSendPos: settings.kdsAutoSendPos ?? true,
      kdsSlaWarningMinutes: settings.kdsSlaWarningMinutes ?? 10,
      kdsSlaDangerMinutes: settings.kdsSlaDangerMinutes ?? 15,
    }));
  }, [settings]);

  const pairingUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://centpos.vercel.app';
    const tokenParam = formData.kdsToken ? `&token=${encodeURIComponent(formData.kdsToken)}` : '';
    return `${origin}/kitchen?store=${encodeURIComponent(activeStoreId)}${tokenParam}`;
  }, [activeStoreId, formData.kdsToken]);

  // Generate QR Code untuk pairing tablet dapur (Opsi A)
  useEffect(() => {
    if (!isUnlocked || !pairingUrl) return;
    let active = true;
    QRCode.toDataURL(pairingUrl, {
      width: 240,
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
  }, [isUnlocked, pairingUrl]);

  // Fetch pantauan live status dapur
  const fetchLiveOrders = useCallback(
    async (silent = false) => {
      if (!isUnlocked) return;
      if (!silent) setIsLoadingOrders(true);
      try {
        const res = await fetch(
          `/api/kitchen/orders?storeId=${encodeURIComponent(activeStoreId)}&mode=owner`,
          { cache: 'no-store' }
        );
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          setOrders(Array.isArray(data.orders) ? data.orders : []);
          if (data.pendingMigration) setPendingMigration(true);
        }
      } catch {
        // ignore network hiccup
      } finally {
        if (!silent) setIsLoadingOrders(false);
      }
    },
    [activeStoreId, isUnlocked]
  );

  useEffect(() => {
    if (!isUnlocked) return;
    void fetchLiveOrders(false);
    const interval = setInterval(() => {
      void fetchLiveOrders(true);
    }, 6000);
    return () => clearInterval(interval);
  }, [isUnlocked, fetchLiveOrders]);

  const handleSaveKdsConfig = async (e?: React.FormEvent, customOverride?: Partial<StoreSettings>) => {
    if (e) e.preventDefault();
    const nextSettings: StoreSettings = {
      ...formData,
      ...customOverride,
      kdsPin: (customOverride?.kdsPin ?? formData.kdsPin ?? '1234').replace(/[^0-9]/g, '') || '1234',
      kdsToken: (customOverride?.kdsToken ?? formData.kdsToken ?? generateRandomKdsToken()).trim(),
      kdsSlaWarningMinutes: Math.max(1, Number(customOverride?.kdsSlaWarningMinutes ?? formData.kdsSlaWarningMinutes ?? 10)),
      kdsSlaDangerMinutes: Math.max(2, Number(customOverride?.kdsSlaDangerMinutes ?? formData.kdsSlaDangerMinutes ?? 15)),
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
        throw new Error(data?.error || 'Gagal menyimpan pengaturan KDS ke cloud.');
      }
      if (data?.kdsPendingMigration) {
        setPendingMigration(true);
      }
      setIsSaved(true);
      setTimeout(() => setIsSaved(false), 2500);
    } catch (err: any) {
      setSaveError(err?.message || 'Gagal menyimpan konfigurasi KDS.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetToken = async () => {
    const newToken = generateRandomKdsToken();
    await handleSaveKdsConfig(undefined, { kdsToken: newToken });
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(pairingUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(KDS_MIGRATION_SQL);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2000);
  };

  const handleSendTestTicket = async () => {
    setIsSendingTest(true);
    setTestNotice(null);
    try {
      const res = await fetch('/api/kitchen/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId: activeStoreId,
          orderNumber: `TEST-${Date.now().toString().slice(-4)}`,
          source: 'POS',
          tableName: 'Meja Uji Coba',
          customerName: 'Tes KDS',
          note: 'Tiket simulasi — tes suara bel & tampilan dapur',
          items: [
            { productId: 'test-1', productName: 'Nasi Goreng Spesial', category: 'Makanan', quantity: 2 },
            { productId: 'test-2', productName: 'Es Teh Manis', category: 'Minuman', quantity: 2 },
          ],
          skipUnlockCheck: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.pendingMigration) {
        setPendingMigration(true);
        setTestNotice('Tabel kitchen_orders belum dibuat di Supabase. Jalankan SQL migrasi di atas terlebih dahulu.');
        return;
      }
      if (!res.ok) {
        throw new Error(data?.error || 'Gagal mengirim tiket uji coba.');
      }
      setTestNotice('Tiket uji coba berhasil dikirim ke Layar Dapur!');
      void fetchLiveOrders(true);
      setTimeout(() => setTestNotice(null), 3500);
    } catch (err: any) {
      setTestNotice(err?.message || 'Gagal mengirim tiket uji coba.');
    } finally {
      setIsSendingTest(false);
    }
  };

  const handleMarkServedFromPos = async (orderId: string) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: 'SERVED' } : o))
    );
    try {
      await fetch('/api/kitchen/orders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          storeId: activeStoreId,
          mode: 'owner',
          status: 'SERVED',
        }),
      });
    } catch {
      void fetchLiveOrders(true);
    }
  };

  // =========================================================================
  // LOCK SCREEN ADD-ON (JIKA BELUM DIBELI)
  // =========================================================================
  if (!isUnlocked) {
    return (
      <div className="w-full max-w-3xl min-w-0 mx-auto p-3 sm:p-6 lg:p-8">
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 text-center space-y-5">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-orange-50 border border-orange-200 flex items-center justify-center text-orange-600">
            <Lock className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 text-orange-700 border border-orange-200 text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Fitur Add-On Premium</span>
            </span>
            <h2 className="text-xl font-extrabold text-slate-900">
              Kitchen Display System (KDS)
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 max-w-lg mx-auto leading-relaxed">
              Ubah tablet, monitor, atau Smart TV di area dapur menjadi layar antrean pesanan real-time tanpa kertas struk dapur — terisolasi penuh dari layar kasir & data keuangan toko.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-left max-w-md mx-auto space-y-2.5 text-xs text-slate-700">
            <div className="flex items-start gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong>Halaman Khusus Dapur (`/kitchen`)</strong> mode gelap kontras tinggi, tanpa menu kasir & omset
              </span>
            </div>
            <div className="flex items-start gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong>Pairing Aman (QR Code + PIN Dapur)</strong> — reset token kapan saja jika perangkat diganti
              </span>
            </div>
            <div className="flex items-start gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong>Pesanan Otomatis Masuk</strong> dari Kasir (Open Bill / Checkout) & QR Self-Order Meja
              </span>
            </div>
            <div className="flex items-start gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong>Timer SLA Warna, Bel Otomatis, Filter Stasiun (Dapur/Bar)</strong> & Rekap Masak All-Day
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsUpgradeModalOpen(true)}
            className="inline-flex items-center gap-2 px-6 py-3 bg-orange-600 hover:bg-orange-700 text-white rounded-xl text-sm font-bold shadow-md transition-all active:scale-95"
          >
            <ArrowUpCircle className="w-4 h-4" />
            <span>Aktifkan Add-On Kitchen Display (KDS)</span>
          </button>
        </div>

        <UpgradeModal
          isOpen={isUpgradeModalOpen}
          onClose={() => setIsUpgradeModalOpen(false)}
          onUnlock={() => {
            const currentFeatures = Array.isArray(settings.unlockedFeatures)
              ? settings.unlockedFeatures
              : [];
            const nextUnlocked = Array.from(new Set([...currentFeatures, 'kitchen_display']));
            onSaveSettings({
              ...settings,
              unlockedFeatures: nextUnlocked,
              kdsPin: settings.kdsPin || '1234',
              kdsToken: settings.kdsToken || generateRandomKdsToken(),
              kdsAutoSendPos: settings.kdsAutoSendPos ?? true,
            });
          }}
          settings={settings}
          storeName={settings.storeName}
          featureCode="kitchen_display"
          featureTitle="Kitchen Display System (KDS)"
          featureDescription="Layar antrean dapur real-time khusus tablet/TV (terisolasi dari kasir) dengan QR Pairing + PIN Dapur, timer SLA, dan notifikasi suara."
          featureBenefits={[
            'Halaman mandiri /kitchen khusus perangkat dapur tanpa akses kasir & keuangan',
            'Pairing cepat via Scan QR Code + PIN Dapur (bisa reset token kapan saja)',
            'Otomatis menerima tiket dari Kasir (Open Bill/Checkout) & QR Self-Order',
            'Timer SLA otomatis (Hijau/Kuning/Merah), filter Dapur/Bar, & Rekap Masak',
          ]}
        />
      </div>
    );
  }

  // =========================================================================
  // PUSAT KONTROL KDS (OWNER / KASIR)
  // =========================================================================
  const activeOrders = orders.filter((o) => o.status !== 'SERVED');
  const pendingCount = activeOrders.filter((o) => o.status === 'PENDING').length;
  const cookingCount = activeOrders.filter((o) => o.status === 'COOKING').length;
  const readyCount = activeOrders.filter((o) => o.status === 'READY').length;
  const servedCount = orders.filter((o) => o.status === 'SERVED').length;

  return (
    <div className="w-full max-w-5xl min-w-0 mx-auto p-3 sm:p-6 lg:p-8 space-y-6 pb-20">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-orange-500 to-rose-600 text-white flex items-center justify-center shadow-md shadow-orange-200">
            <Monitor className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-extrabold text-slate-900">Layar Dapur (KDS)</h1>
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                ADD-ON AKTIF
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Hubungkan tablet/TV dapur dengan QR Pairing + PIN Dapur, lalu pantau status masakan secara real-time.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSendTestTicket}
            disabled={isSendingTest}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-bold transition-colors disabled:opacity-50"
          >
            {isSendingTest ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>Kirim Tes ke Dapur</span>
          </button>

          <a
            href={pairingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-sm transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Buka Layar Dapur</span>
          </a>
        </div>
      </div>

      {testNotice && (
        <div className="p-3.5 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0" />
          <span>{testNotice}</span>
        </div>
      )}

      {/* Migration Notice jika tabel kitchen_orders belum dibuat di Supabase */}
      {pendingMigration && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="flex-1 text-xs text-amber-900">
              <p className="font-bold">Setup Database KDS Diperlukan (1 Kali Saja)</p>
              <p className="mt-0.5 text-amber-800">
                Salin SQL berikut lalu jalankan di <strong>Supabase SQL Editor</strong> proyek Possify Anda untuk membuat tabel{' '}
                <code className="bg-amber-100 px-1 rounded">kitchen_orders</code> dan kolom PIN/Token KDS.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopySql}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0"
            >
              {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedSql ? 'Tersalin!' : 'Salin SQL'}</span>
            </button>
          </div>
        </div>
      )}

      {/* GRID UTAMA: PAIRING QR+PIN & PENGATURAN KDS */}
      <form onSubmit={handleSaveKdsConfig} className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Card Kiri: QR Code Pairing Opsi A */}
        <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 shadow-sm p-5 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-orange-600" />
                <h2 className="text-sm font-extrabold text-slate-900">QR Pairing Perangkat Dapur</h2>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                Opsi A • Aman
              </span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Scan QR ini dari kamera tablet/HP dapur, lalu masukkan <strong>PIN Dapur</strong>. Tablet akan langsung masuk ke layar antrean tanpa bisa membuka kasir.
            </p>
          </div>

          <div className="flex flex-col items-center justify-center bg-slate-50 border border-slate-200 rounded-2xl p-4">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="QR Code Pairing Layar Dapur KDS"
                className="w-48 h-48 rounded-xl shadow-xs border border-slate-200 bg-white p-1.5"
              />
            ) : (
              <div className="w-48 h-48 rounded-xl bg-slate-200/60 flex items-center justify-center text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin" />
              </div>
            )}
            <div className="mt-3 text-center">
              <div className="text-[11px] font-bold text-slate-700">{settings.storeName}</div>
              <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                Token: {formData.kdsToken}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl p-1.5">
              <input
                type="text"
                readOnly
                value={pairingUrl}
                className="flex-1 bg-transparent text-[11px] font-mono text-slate-600 px-2 focus:outline-none truncate"
              />
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold shrink-0"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Disalin' : 'Salin Link'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleResetToken}
              disabled={isSaving}
              className="w-full py-2 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reset Token Pairing (Putuskan Tablet Lama)</span>
            </button>
          </div>
        </div>

        {/* Card Kanan: PIN Dapur & SLA Settings */}
        <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 shadow-sm p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-indigo-600" />
              <h2 className="text-sm font-extrabold text-slate-900">Keamanan PIN & Pengaturan Dapur</h2>
            </div>

            {/* PIN Dapur */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-orange-600" />
                <span>PIN Dapur (4–6 Digit Angka)</span>
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={6}
                    value={formData.kdsPin || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        kdsPin: e.target.value.replace(/[^0-9]/g, ''),
                      })
                    }
                    placeholder="1234"
                    className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-white border border-slate-300 text-sm font-mono font-bold text-slate-900 tracking-widest focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((p) => !p)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                PIN ini dimasukkan oleh koki di perangkat dapur setelah scan QR Code di samping. Jangan lupa klik <strong>Simpan Pengaturan</strong> setelah mengubah PIN.
              </p>
            </div>

            {/* Auto Send POS */}
            <label className="flex items-start justify-between gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
              <div>
                <div className="text-xs font-bold text-slate-800">
                  Otomatis Kirim Pesanan dari Kasir ke Dapur
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Setiap kasir klik <em>Simpan Pesanan (Open Bill)</em> atau <em>Bayar / Checkout</em>, tiket otomatis dikirim ke layar dapur (anti-dobel untuk tambahan menu di meja sama).
                </p>
              </div>
              <input
                type="checkbox"
                checked={formData.kdsAutoSendPos ?? true}
                onChange={(e) =>
                  setFormData({ ...formData, kdsAutoSendPos: e.target.checked })
                }
                className="w-5 h-5 mt-0.5 accent-orange-600 rounded cursor-pointer shrink-0"
              />
            </label>

            {/* Batas SLA Warna */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200">
                <label className="block text-xs font-bold text-amber-900 mb-1">
                  SLA Peringatan Kuning (Menit)
                </label>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={formData.kdsSlaWarningMinutes ?? 10}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      kdsSlaWarningMinutes: Number(e.target.value) || 10,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-white border border-amber-300 text-sm font-bold text-slate-900 focus:outline-none focus:border-amber-500"
                />
                <p className="text-[10px] text-amber-800 mt-1">
                  Header kartu berubah kuning saat antre &ge; nilai ini.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-rose-50/70 border border-rose-200">
                <label className="block text-xs font-bold text-rose-900 mb-1">
                  SLA Keterlambatan Merah (Menit)
                </label>
                <input
                  type="number"
                  min={2}
                  max={180}
                  value={formData.kdsSlaDangerMinutes ?? 15}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      kdsSlaDangerMinutes: Number(e.target.value) || 15,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-white border border-rose-300 text-sm font-bold text-slate-900 focus:outline-none focus:border-rose-500"
                />
                <p className="text-[10px] text-rose-800 mt-1">
                  Header kartu merah berkedip saat antre &ge; nilai ini.
                </p>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs">
              {saveError && <span className="text-rose-600 font-semibold">{saveError}</span>}
              {isSaved && (
                <span className="text-emerald-600 font-bold inline-flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" /> Pengaturan KDS tersimpan ke cloud!
                </span>
              )}
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-all active:scale-95"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Simpan Pengaturan KDS</span>
            </button>
          </div>
        </div>
      </form>

      {/* PANTAUAN LIVE STATUS DAPUR */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ChefHat className="w-5 h-5 text-orange-600" />
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">Pantauan Live Status Dapur</h2>
              <p className="text-[11px] text-slate-500">
                Pantau pesanan yang sedang dimasak & segera antar yang berstatus Siap Saji.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-700 text-xs font-bold">
              Baru: {pendingCount}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 text-xs font-bold">
              Dimasak: {cookingCount}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
              Siap Antar: {readyCount}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-xs font-bold">
              Selesai: {servedCount}
            </span>
            <button
              type="button"
              onClick={() => void fetchLiveOrders(false)}
              className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
              title="Refresh status dapur"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingOrders ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="p-5">
          {activeOrders.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400">
                <UtensilsCrossed className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-slate-700">Belum ada antrean aktif di dapur</p>
              <p className="text-xs text-slate-500">
                Buat pesanan dari Menu Kasir atau klik tombol <strong>Kirim Tes ke Dapur</strong> di atas untuk mencobanya.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {activeOrders.map((order) => {
                const mins = Math.max(
                  0,
                  Math.floor((nowMs - new Date(order.createdAt).getTime()) / 60000)
                );
                return (
                  <div
                    key={order.id}
                    className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                      order.status === 'READY'
                        ? 'bg-emerald-50/70 border-emerald-300'
                        : order.status === 'COOKING'
                        ? 'bg-amber-50/50 border-amber-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div>
                          <div className="text-sm font-extrabold text-slate-900">
                            {order.tableName}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            #{order.orderNumber} • {order.source === 'QR_ORDER' ? 'QR Meja' : 'Kasir'}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                            order.status === 'READY'
                              ? 'bg-emerald-600 text-white'
                              : order.status === 'COOKING'
                              ? 'bg-orange-500 text-white'
                              : 'bg-sky-600 text-white'
                          }`}
                        >
                          {order.status === 'READY'
                            ? 'Siap Antar'
                            : order.status === 'COOKING'
                            ? 'Dimasak'
                            : 'Baru'}
                        </span>
                      </div>

                      <ul className="space-y-1 text-xs text-slate-700">
                        {order.items.map((it) => (
                          <li
                            key={it.id}
                            className={`flex items-center justify-between gap-2 ${
                              it.done ? 'line-through text-slate-400' : 'font-medium'
                            }`}
                          >
                            <span className="truncate">
                              {it.quantity}× {it.productName}
                            </span>
                            {it.done && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 font-semibold">
                        <Clock className="w-3 h-3" />
                        {mins === 0 ? 'Baru saja' : `${mins} mnt lalu`}
                      </span>

                      {order.status === 'READY' && (
                        <button
                          type="button"
                          onClick={() => void handleMarkServedFromPos(order.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Sudah Diantar</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
