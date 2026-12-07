'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  ArrowUpCircle,
  Calendar,
  CalendarCheck,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  Lock,
  MessageCircle,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  Settings2,
  Sparkles,
  UserCheck,
  Users,
  UtensilsCrossed,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AuthUser,
  ReservationStatus,
  StoreSettings,
  TableReservation,
} from '../types/pos';
import { formatCurrency } from '../utils/format';
import { UpgradeModal } from './UpgradeModal';

interface ReservationsViewProps {
  settings: StoreSettings;
  onSaveSettings: (settings: StoreSettings) => void | Promise<any>;
  storeId?: string;
  currentUser?: AuthUser | null;
  isOffline?: boolean;
}

const DEFAULT_TABLES = [
  { id: '01', name: 'Meja 01', capacity: 2, area: 'Indoor AC' },
  { id: '02', name: 'Meja 02', capacity: 4, area: 'Indoor AC' },
  { id: '03', name: 'Meja 03', capacity: 4, area: 'Dekat Jendela' },
  { id: '04', name: 'Meja 04', capacity: 6, area: 'Semi Outdoor' },
  { id: '05', name: 'Meja 05', capacity: 8, area: 'Ruang VIP / Grup' },
  { id: '06', name: 'Meja 06', capacity: 4, area: 'Outdoor' },
];

const RESERVATION_MIGRATION_SQL = `-- Jalankan di Supabase SQL Editor proyek CentPOS Anda
CREATE TABLE IF NOT EXISTS public.table_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id TEXT NOT NULL,
  booking_code TEXT UNIQUE NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  party_size INTEGER NOT NULL DEFAULT 2,
  table_id TEXT NOT NULL,
  table_name TEXT NOT NULL,
  reservation_date TEXT NOT NULL,
  reservation_time TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 120,
  cook_timing TEXT NOT NULL DEFAULT 'on_arrival',
  pre_order_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  pre_order_total NUMERIC NOT NULL DEFAULT 0,
  deposit_amount NUMERIC NOT NULL DEFAULT 0,
  deposit_payment_status TEXT NOT NULL DEFAULT 'none',
  is_pre_order_fully_paid BOOLEAN NOT NULL DEFAULT false,
  midtrans_snap_token TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING',
  note TEXT,
  source TEXT NOT NULL DEFAULT 'ONLINE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_table_reservations_store_date
  ON public.table_reservations (store_id, reservation_date, reservation_time);

CREATE INDEX IF NOT EXISTS idx_table_reservations_code
  ON public.table_reservations (booking_code);

ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS enable_table_reservation BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS reservation_require_dp BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS reservation_dp_amount NUMERIC DEFAULT 50000,
  ADD COLUMN IF NOT EXISTS reservation_allow_preorder BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS reservation_duration_min INTEGER DEFAULT 120,
  ADD COLUMN IF NOT EXISTS reservation_open_time TEXT DEFAULT '10:00',
  ADD COLUMN IF NOT EXISTS reservation_close_time TEXT DEFAULT '21:00';`;

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeIndonesianPhoneForWa(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('62')) return digits;
  return `62${digits}`;
}

export const ReservationsView: React.FC<ReservationsViewProps> = ({
  settings,
  onSaveSettings,
  storeId,
  currentUser,
  isOffline = false,
}) => {
  const activeStoreId = storeId || 'default-store';
  const isOwner = currentUser?.role !== 'cashier';
  const isUnlocked = Boolean(settings?.unlockedFeatures?.includes('table_reservation'));
  const isTableLayoutUnlocked = Boolean(
    settings?.unlockedFeatures?.includes('table_layout_config')
  );
  const availableTablesForManual = useMemo(() => {
    if (isTableLayoutUnlocked) {
      if (Array.isArray(settings.storeTables) && settings.storeTables.length > 0) {
        return settings.storeTables.map((t) => ({
          id: t.id,
          name: t.name,
          capacity: t.capacity,
          area: t.area,
        }));
      }
      return DEFAULT_TABLES;
    }
    return DEFAULT_TABLES.map((t) => ({
      id: t.id,
      name: t.name,
      capacity: null as number | null,
      area: '',
    }));
  }, [isTableLayoutUnlocked, settings.storeTables]);
  const todayStr = useMemo(() => getTodayDateString(), []);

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
    enableTableReservation: settings.enableTableReservation ?? true,
    reservationRequireDp: settings.reservationRequireDp ?? true,
    reservationDpAmount: settings.reservationDpAmount ?? 50000,
    reservationAllowPreOrder: settings.reservationAllowPreOrder ?? true,
    reservationDurationMinutes: settings.reservationDurationMinutes ?? 120,
    reservationOpenTime: settings.reservationOpenTime || '10:00',
    reservationCloseTime: settings.reservationCloseTime || '21:00',
  }));

  const [reservations, setReservations] = useState<TableReservation[]>([]);
  const [filterTab, setFilterTab] = useState<'today' | 'upcoming' | 'seated' | 'all'>('today');
  const [isLoading, setIsLoading] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pendingMigration, setPendingMigration] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);

  // Manual booking modal state
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [manualDate, setManualDate] = useState(todayStr);
  const [manualTime, setManualTime] = useState('19:00');
  const [manualPax, setManualPax] = useState(4);
  const [manualTableId, setManualTableId] = useState('02');
  const [manualDeposit, setManualDeposit] = useState(0);
  const [manualNote, setManualNote] = useState('');
  const [isSubmittingManual, setIsSubmittingManual] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);

  useEffect(() => {
    setFormData((prev) => ({
      ...settings,
      enableTableReservation: settings.enableTableReservation ?? prev.enableTableReservation ?? true,
      reservationRequireDp: settings.reservationRequireDp ?? prev.reservationRequireDp ?? true,
      reservationDpAmount: settings.reservationDpAmount ?? prev.reservationDpAmount ?? 50000,
      reservationAllowPreOrder:
        settings.reservationAllowPreOrder ?? prev.reservationAllowPreOrder ?? true,
      reservationDurationMinutes:
        settings.reservationDurationMinutes ?? prev.reservationDurationMinutes ?? 120,
      reservationOpenTime: settings.reservationOpenTime || prev.reservationOpenTime || '10:00',
      reservationCloseTime: settings.reservationCloseTime || prev.reservationCloseTime || '21:00',
    }));
  }, [settings]);

  const bookingUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://centpos.vercel.app';
    return `${origin}/booking?storeId=${encodeURIComponent(activeStoreId)}`;
  }, [activeStoreId]);

  useEffect(() => {
    if (!isUnlocked || !bookingUrl) return;
    let active = true;
    QRCode.toDataURL(bookingUrl, {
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
  }, [isUnlocked, bookingUrl]);

  const fetchReservations = useCallback(
    async (silent = false) => {
      if (!isUnlocked) return;
      if (!silent) setIsLoading(true);
      try {
        const res = await fetch(
          `/api/reservations?storeId=${encodeURIComponent(activeStoreId)}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        setIsServerUnreachable(false);
        const data = await res.json().catch(() => ({}));
        if (data.pendingMigration) {
          setPendingMigration(true);
        } else {
          setPendingMigration(false);
        }
        if (Array.isArray(data.reservations)) {
          setReservations(data.reservations);
        }
      } catch {
        setIsServerUnreachable(true);
      } finally {
        if (!silent) setIsLoading(false);
      }
    },
    [activeStoreId, isUnlocked]
  );

  useEffect(() => {
    if (!isUnlocked) return;
    fetchReservations(false);
    const interval = setInterval(() => {
      if (typeof navigator === 'undefined' || navigator.onLine) {
        fetchReservations(true);
      }
    }, 8000);
    return () => clearInterval(interval);
  }, [isUnlocked, fetchReservations]);

  useEffect(() => {
    if (isUnlocked && isDeviceOnline && !isOffline) {
      fetchReservations(true);
    }
  }, [isUnlocked, isDeviceOnline, isOffline, fetchReservations]);

  const counts = useMemo(() => {
    const today = reservations.filter(
      (r) =>
        r.reservationDate === todayStr &&
        ['PENDING', 'CONFIRMED', 'SEATED'].includes(r.status)
    ).length;
    const upcoming = reservations.filter(
      (r) =>
        r.reservationDate >= todayStr && ['PENDING', 'CONFIRMED'].includes(r.status)
    ).length;
    const seated = reservations.filter((r) => r.status === 'SEATED').length;
    return { today, upcoming, seated, all: reservations.length };
  }, [reservations, todayStr]);

  const filteredReservations = useMemo(() => {
    if (filterTab === 'today') {
      return reservations.filter((r) => r.reservationDate === todayStr);
    }
    if (filterTab === 'upcoming') {
      return reservations.filter(
        (r) => r.reservationDate >= todayStr && ['PENDING', 'CONFIRMED'].includes(r.status)
      );
    }
    if (filterTab === 'seated') {
      return reservations.filter((r) => r.status === 'SEATED');
    }
    return reservations;
  }, [reservations, filterTab, todayStr]);

  const handleUpdateStatus = async (rsv: TableReservation, nextStatus: ReservationStatus) => {
    if (isOfflineMode) return;
    setUpdatingId(rsv.id);
    setStatusFeedback(null);
    try {
      const res = await fetch('/api/reservations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reservationId: rsv.id,
          storeId: activeStoreId,
          status: nextStatus,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusFeedback(data.error || 'Gagal memperbarui status reservasi.');
        return;
      }
      if (data.reservation) {
        setReservations((prev) =>
          prev.map((item) => (item.id === rsv.id ? data.reservation : item))
        );
      }
      if (nextStatus === 'SEATED') {
        if (data.dispatchedToKds) {
          setStatusFeedback(
            `Check-In ${rsv.customerName} (${rsv.tableName}) berhasil! Menu Pre-Order otomatis dikirim ke Layar Dapur (KDS) & meja ditandai terisi di Kasir.`
          );
        } else {
          setStatusFeedback(
            `Check-In ${rsv.customerName} (${rsv.tableName}) berhasil! Meja otomatis ditandai terisi di Denah Meja Kasir.`
          );
        }
      }
    } catch {
      setIsServerUnreachable(true);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleCreateManualBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isOfflineMode) return;
    if (!manualName.trim() || !manualPhone.trim()) {
      setManualError('Nama tamu dan nomor WhatsApp wajib diisi.');
      return;
    }

    setIsSubmittingManual(true);
    setManualError(null);
    try {
      const matchedTable = availableTablesForManual.find((t) => t.id === manualTableId);
      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId: activeStoreId,
          source: 'MANUAL',
          customerName: manualName.trim(),
          customerPhone: manualPhone.trim(),
          partySize: manualPax,
          tableId: manualTableId,
          tableName: matchedTable?.name || `Meja ${manualTableId}`,
          reservationDate: manualDate,
          reservationTime: manualTime,
          depositAmount: manualDeposit,
          note: manualNote.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.pendingMigration) setPendingMigration(true);
        setManualError(data.error || 'Gagal menyimpan reservasi manual.');
        return;
      }
      if (data.reservation) {
        setReservations((prev) => [data.reservation, ...prev]);
      }
      setManualName('');
      setManualPhone('');
      setManualDeposit(0);
      setManualNote('');
      setIsManualModalOpen(false);
      setStatusFeedback(`Reservasi manual #${data.reservation?.bookingCode || ''} berhasil dibuat.`);
    } catch {
      setManualError('Koneksi terputus saat menyimpan reservasi.');
      setIsServerUnreachable(true);
    } finally {
      setIsSubmittingManual(false);
    }
  };

  const handleSaveReservationSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isOfflineMode) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      const updatedSettings: StoreSettings = {
        ...settings,
        enableTableReservation: Boolean(formData.enableTableReservation),
        reservationRequireDp: Boolean(formData.reservationRequireDp),
        reservationDpAmount: Math.max(0, Number(formData.reservationDpAmount || 0)),
        reservationAllowPreOrder: Boolean(formData.reservationAllowPreOrder),
        reservationDurationMinutes: Math.max(30, Number(formData.reservationDurationMinutes || 120)),
        reservationOpenTime: formData.reservationOpenTime || '10:00',
        reservationCloseTime: formData.reservationCloseTime || '21:00',
      };

      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-store-id': activeStoreId,
        },
        body: JSON.stringify(updatedSettings),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan pengaturan reservasi.');
      }
      if (data.reservationPendingMigration) {
        setPendingMigration(true);
      }
      await onSaveSettings(updatedSettings);
      setIsSaved(true);
      setTimeout(() => setIsSaved(false), 3000);
    } catch (err: any) {
      setSaveError(err?.message || 'Gagal menyimpan pengaturan.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(bookingUrl).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopySql = () => {
    navigator.clipboard?.writeText(RESERVATION_MIGRATION_SQL).catch(() => {});
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2000);
  };

  const buildWaConfirmLink = (rsv: TableReservation): string => {
    const waPhone = normalizeIndonesianPhoneForWa(rsv.customerPhone);
    const preOrderText =
      rsv.preOrderItems.length > 0
        ? `\nMenu Pre-Order:\n${rsv.preOrderItems
            .map((it) => `- ${it.quantity}x ${it.productName}`)
            .join('\n')}`
        : '';
    const msg =
      `Halo Kak ${rsv.customerName}, reservasi Anda di *${settings.storeName || 'Toko Kami'}* sudah kami terima!\n\n` +
      `Kode Booking: *#${rsv.bookingCode}*\n` +
      `Jadwal: ${rsv.reservationDate} pukul ${rsv.reservationTime}\n` +
      `Meja: ${rsv.tableName} (${rsv.partySize} orang)` +
      preOrderText +
      `\n\nTunjukkan kode booking ini ke kasir saat tiba ya Kak. Terima kasih!`;
    return `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`;
  };

  // ================= ADD-ON LOCK SCREEN =================
  if (!isUnlocked) {
    return (
      <div className="w-full max-w-4xl min-w-0 mx-auto p-3 sm:p-6 lg:p-8 box-border">
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="bg-gradient-to-br from-violet-700 via-violet-600 to-indigo-700 p-6 sm:p-8 text-white">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-xs font-bold mb-4">
              <Lock className="w-3.5 h-3.5" /> Add-On Premium Possify
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              Booking / Reservasi Meja + Pre-Order Menu
            </h1>
            <p className="text-violet-100 text-sm sm:text-base mt-2 max-w-2xl">
              Terima reservasi meja online dari Instagram, WhatsApp, atau Google Maps lengkap dengan
              cek bentrok jadwal otomatis, Pre-Order menu ke KDS, dan pembayaran DP Midtrans anti-ghosting.
            </p>
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-2xl bg-violet-50/70 border border-violet-100">
                <CalendarCheck className="w-6 h-6 text-violet-600 mb-2" />
                <h3 className="font-bold text-slate-900 text-sm">Cek Slot & Meja Otomatis</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Pelanggan pilih tanggal, jam, jumlah tamu, dan meja tanpa risiko double-booking.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-100">
                <UtensilsCrossed className="w-6 h-6 text-indigo-600 mb-2" />
                <h3 className="font-bold text-slate-900 text-sm">Pre-Order Menu + KDS</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Menu Pre-Order langsung terhubung ke Layar Dapur (KDS) saat tamu Check-In di kasir.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-100">
                <Sparkles className="w-6 h-6 text-emerald-600 mb-2" />
                <h3 className="font-bold text-slate-900 text-sm">DP Anti No-Show & Denah Meja</h3>
                <p className="text-xs text-slate-600 mt-1">
                  DP Midtrans otomatis memotong tagihan kasir dan meja muncul sebagai Reserved di Denah Meja.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase">Aktifkan Sekali Bayar</p>
                <p className="text-lg font-black text-slate-900">
                  Modul Reservasi Meja + Pre-Order
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsUpgradeModalOpen(true)}
                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-violet-600 text-white text-sm font-bold hover:bg-violet-700 flex items-center justify-center gap-2 shadow-sm"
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
              new Set([...(settings.unlockedFeatures || []), 'table_reservation'])
            );
            onSaveSettings({ ...settings, unlockedFeatures: unlocked });
          }}
          settings={settings}
          storeName={settings?.storeName}
          featureCode="table_reservation"
          featureTitle="Modul Booking / Reservasi Meja + Pre-Order"
          featureDescription="Halaman booking publik, cek bentrok jadwal & meja otomatis, Pre-Order menu ke KDS, DP Midtrans anti No-Show, dan sinkronisasi Denah Meja Kasir."
          featureBenefits={[
            'Halaman /booking publik dengan Link & QR siap sebar ke Instagram / WhatsApp',
            'Cek ketersediaan kursi & anti double-booking otomatis per meja',
            'Pelanggan bisa Pre-Order menu yang langsung masuk KDS saat Check-In',
            'Pembayaran DP / Lunas Pre-Order via Midtrans otomatis potong tagihan kasir',
          ]}
        />
      </div>
    );
  }

  return (
    <div className="w-full max-w-6xl min-w-0 mx-auto p-3 sm:p-6 lg:p-8 box-border space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
              <CalendarCheck className="w-6 h-6 text-violet-600 shrink-0" />
              Reservasi Meja
            </h1>
            {isOfflineMode ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 border border-rose-200">
                <WifiOff className="w-3 h-3" /> Offline
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Online • Auto-Sync 8 dtk
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Kelola booking online & manual, Check-In tamu ke Denah Meja, dan teruskan Pre-Order ke KDS.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isOfflineMode || isLoading}
            onClick={() => fetchReservations(false)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 disabled:opacity-50 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
          <button
            type="button"
            disabled={isOfflineMode}
            onClick={() => {
              setManualError(null);
              setIsManualModalOpen(true);
            }}
            className="px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-bold hover:bg-violet-700 disabled:opacity-50 flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" /> Input Reservasi Manual
          </button>
        </div>
      </div>

      {/* Offline Banner */}
      {isOfflineMode && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-rose-800 text-xs sm:text-sm flex items-start gap-3">
          <WifiOff className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Koneksi Internet Terputus / Server Tidak Terjangkau</p>
            <p className="text-rose-700 mt-0.5">
              Daftar reservasi yang tampil adalah data terakhir sebelum offline. Aksi Check-In,
              konfirmasi, dan input reservasi baru dinonaktifkan sementara hingga internet pulih.
            </p>
          </div>
        </div>
      )}

      {/* Pending SQL Migration Banner */}
      {pendingMigration && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-amber-900 space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm">
                <p className="font-bold">Tabel Supabase `table_reservations` Belum Dijalankan</p>
                <p className="text-amber-800 mt-0.5">
                  Salin SQL di bawah ini dan jalankan sekali saja di Supabase SQL Editor proyek Possify Anda agar reservasi online & manual bisa tersimpan.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopySql}
              className="shrink-0 px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 flex items-center gap-1.5"
            >
              {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedSql ? 'Tersalin' : 'Salin SQL'}
            </button>
          </div>
        </div>
      )}

      {/* Feedback Banner */}
      {statusFeedback && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-emerald-800 text-xs sm:text-sm font-medium flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{statusFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusFeedback(null)}
            className="text-emerald-600 hover:text-emerald-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Grid */}
      <div className={`grid grid-cols-1 ${isOwner ? 'lg:grid-cols-12' : ''} gap-5 items-start`}>
        {/* LEFT COLUMN: Daftar Reservasi */}
        <div className={`${isOwner ? 'lg:col-span-8' : ''} min-w-0 space-y-4`}>
          {/* Filter Tabs */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            {[
              { id: 'today', label: 'Hari Ini', count: counts.today },
              { id: 'upcoming', label: 'Aktif / Mendatang', count: counts.upcoming },
              { id: 'seated', label: 'Check-In', count: counts.seated },
              { id: 'all', label: 'Semua', count: counts.all },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id as any)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-2 border transition-colors ${
                  filterTab === tab.id
                    ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                    filterTab === tab.id
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          {/* Reservations List */}
          {isLoading && reservations.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center text-slate-400">
              <Loader2 className="w-7 h-7 animate-spin text-violet-600 mx-auto mb-2" />
              <p className="text-sm font-medium">Memuat data reservasi...</p>
            </div>
          ) : filteredReservations.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center">
              <div className="w-12 h-12 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center mx-auto mb-3">
                <Calendar className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-slate-800">Belum Ada Reservasi di Tab Ini</p>
              <p className="text-xs text-slate-500 mt-1">
                Bagikan link booking publik ke Instagram/WhatsApp atau input reservasi manual dari tombol di atas.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredReservations.map((rsv) => {
                const isUpdating = updatingId === rsv.id;
                const statusBadge =
                  rsv.status === 'CONFIRMED'
                    ? 'bg-violet-100 text-violet-800 border-violet-200'
                    : rsv.status === 'SEATED'
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                    : rsv.status === 'COMPLETED'
                    ? 'bg-slate-100 text-slate-700 border-slate-200'
                    : rsv.status === 'NO_SHOW' || rsv.status === 'CANCELLED'
                    ? 'bg-rose-100 text-rose-700 border-rose-200'
                    : 'bg-amber-100 text-amber-800 border-amber-200';

                const statusLabel =
                  rsv.status === 'CONFIRMED'
                    ? 'Terkonfirmasi'
                    : rsv.status === 'SEATED'
                    ? 'Check-In (Di Meja)'
                    : rsv.status === 'COMPLETED'
                    ? 'Selesai'
                    : rsv.status === 'NO_SHOW'
                    ? 'No-Show'
                    : rsv.status === 'CANCELLED'
                    ? 'Dibatalkan'
                    : 'Menunggu';

                return (
                  <div
                    key={rsv.id}
                    className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-4 sm:p-5 space-y-3.5"
                  >
                    {/* Top Row */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-black text-violet-700 bg-violet-50 border border-violet-200 px-2 py-0.5 rounded-lg">
                            #{rsv.bookingCode}
                          </span>
                          <span
                            className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${statusBadge}`}
                          >
                            {statusLabel}
                          </span>
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                            {rsv.source === 'MANUAL' ? 'Manual Kasir' : 'Booking Online'}
                          </span>
                        </div>
                        <h3 className="text-base font-extrabold text-slate-900 mt-1.5">
                          {rsv.customerName}
                        </h3>
                        <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                          <Phone className="w-3.5 h-3.5" /> {rsv.customerPhone}
                        </p>
                      </div>

                      <div className="text-left sm:text-right bg-slate-50 border border-slate-200/70 rounded-2xl px-3 py-2 text-xs">
                        <p className="font-extrabold text-slate-900 flex items-center gap-1.5 sm:justify-end">
                          <Clock className="w-3.5 h-3.5 text-violet-600" />
                          {rsv.reservationDate} • {rsv.reservationTime}
                        </p>
                        <p className="font-bold text-violet-700 mt-0.5 flex items-center gap-1.5 sm:justify-end">
                          <Users className="w-3.5 h-3.5" /> {rsv.tableName} ({rsv.partySize} Org)
                        </p>
                      </div>
                    </div>

                    {/* Deposit & Pre-Order Summary */}
                    {(rsv.depositAmount > 0 || rsv.preOrderItems.length > 0 || rsv.note) && (
                      <div className="space-y-2.5">
                        {rsv.depositAmount > 0 && (
                          <div
                            className={`rounded-xl px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 border ${
                              rsv.depositPaymentStatus === 'paid'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : 'bg-amber-50 border-amber-200 text-amber-800'
                            }`}
                          >
                            <span className="font-bold">
                              {rsv.isPreOrderFullyPaid
                                ? 'Pre-Order Dibayar Lunas'
                                : 'DP Reservasi'}
                              : {formatCurrency(rsv.depositAmount)}
                            </span>
                            <span className="text-[11px] font-black uppercase">
                              {rsv.depositPaymentStatus === 'paid'
                                ? '✓ LUNAS'
                                : rsv.depositPaymentStatus === 'failed'
                                ? '✕ GAGAL'
                                : '⏳ MENUNGGU BAYAR'}
                            </span>
                          </div>
                        )}

                        {rsv.preOrderItems.length > 0 && (
                          <div className="rounded-2xl bg-violet-50/50 border border-violet-100 p-3 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-1 mb-1.5">
                              <span className="font-bold text-violet-900 flex items-center gap-1.5">
                                <ChefHat className="w-3.5 h-3.5" /> Pre-Order Menu (
                                {rsv.preOrderItems.reduce((a, b) => a + b.quantity, 0)} item)
                              </span>
                              <span className="text-[11px] font-semibold text-violet-700 bg-white px-2 py-0.5 rounded-full border border-violet-200">
                                {rsv.cookTiming === 'on_time'
                                  ? `Siap tepat jam ${rsv.reservationTime}`
                                  : 'Masak saat Check-In'}
                              </span>
                            </div>
                            <ul className="space-y-1 text-slate-700">
                              {rsv.preOrderItems.map((it, idx) => (
                                <li key={`${it.productId}-${idx}`} className="flex justify-between">
                                  <span>
                                    {it.quantity}x {it.productName}
                                  </span>
                                  <span className="font-semibold">
                                    {formatCurrency(it.subtotal)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                            <div className="flex justify-between font-extrabold text-slate-900 border-t border-violet-200/70 mt-2 pt-1.5">
                              <span>Total Pre-Order</span>
                              <span>{formatCurrency(rsv.preOrderTotal)}</span>
                            </div>
                          </div>
                        )}

                        {rsv.note && (
                          <p className="text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2">
                            <strong>Catatan:</strong> {rsv.note}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                      {rsv.customerPhone && (
                        <a
                          href={buildWaConfirmLink(rsv)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold hover:bg-emerald-100 flex items-center gap-1.5"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> Kirim WA
                        </a>
                      )}

                      {rsv.status === 'PENDING' && (
                        <button
                          type="button"
                          disabled={isOfflineMode || isUpdating}
                          onClick={() => handleUpdateStatus(rsv, 'CONFIRMED')}
                          className="px-3.5 py-2 rounded-xl bg-violet-600 text-white text-xs font-bold hover:bg-violet-700 disabled:opacity-50 flex items-center gap-1.5"
                        >
                          {isUpdating ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          Konfirmasi
                        </button>
                      )}

                      {(rsv.status === 'PENDING' || rsv.status === 'CONFIRMED') && (
                        <button
                          type="button"
                          disabled={isOfflineMode || isUpdating}
                          onClick={() => handleUpdateStatus(rsv, 'SEATED')}
                          className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-1.5"
                        >
                          {isUpdating ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <UserCheck className="w-3.5 h-3.5" />
                          )}
                          Tamu Datang (Check-In)
                        </button>
                      )}

                      {rsv.status === 'SEATED' && (
                        <button
                          type="button"
                          disabled={isOfflineMode || isUpdating}
                          onClick={() => handleUpdateStatus(rsv, 'COMPLETED')}
                          className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-50 flex items-center gap-1.5"
                        >
                          <Check className="w-3.5 h-3.5" /> Selesai / Kosongkan
                        </button>
                      )}

                      {(rsv.status === 'PENDING' || rsv.status === 'CONFIRMED') && (
                        <>
                          <button
                            type="button"
                            disabled={isOfflineMode || isUpdating}
                            onClick={() => handleUpdateStatus(rsv, 'NO_SHOW')}
                            className="px-3 py-2 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs font-bold hover:bg-amber-100 disabled:opacity-50"
                          >
                            No-Show
                          </button>
                          <button
                            type="button"
                            disabled={isOfflineMode || isUpdating}
                            onClick={() => handleUpdateStatus(rsv, 'CANCELLED')}
                            className="px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold hover:bg-rose-100 disabled:opacity-50 flex items-center gap-1"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Batal
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Link Booking & Pengaturan (Owner Only) */}
        {isOwner && (
          <div className="lg:col-span-4 min-w-0 space-y-4">
            {/* Link & QR Booking Publik */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-5 space-y-4">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0">
                  <QrCode className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-extrabold text-slate-900">Link Booking Publik</h2>
                  <p className="text-[11px] text-slate-500">
                    Pasang di Bio Instagram, WA Business, atau Google Maps.
                  </p>
                </div>
              </div>

              {qrDataUrl && (
                <div className="bg-slate-50 rounded-2xl p-4 flex flex-col items-center border border-slate-200/70">
                  <img
                    src={qrDataUrl}
                    alt="QR Booking Meja"
                    className="w-40 h-40 rounded-xl bg-white p-2 border border-slate-200"
                  />
                  <p className="text-[11px] text-slate-500 mt-2 font-medium text-center">
                    Scan QR untuk reservasi meja & Pre-Order
                  </p>
                </div>
              )}

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-[11px] text-slate-600 break-all font-mono">
                {bookingUrl}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="py-2.5 px-3 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 flex items-center justify-center gap-1.5"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedLink ? 'Tersalin' : 'Salin Link'}
                </button>
                <a
                  href={bookingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2.5 px-3 rounded-xl border border-violet-200 bg-violet-50 text-violet-700 text-xs font-bold hover:bg-violet-100 flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Buka Form
                </a>
              </div>
            </div>

            {/* Pengaturan Reservasi */}
            <form
              onSubmit={handleSaveReservationSettings}
              className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-5 space-y-4"
            >
              <div className="flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-violet-600" />
                <h2 className="text-sm font-extrabold text-slate-900">Pengaturan Reservasi</h2>
              </div>

              <label className="flex items-center justify-between gap-3 cursor-pointer p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                <div>
                  <p className="text-xs font-bold text-slate-900">Aktifkan Booking Online</p>
                  <p className="text-[11px] text-slate-500">
                    Izinkan pelanggan booking dari halaman publik.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(formData.enableTableReservation)}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      enableTableReservation: e.target.checked,
                    }))
                  }
                  className="w-4 h-4 accent-violet-600"
                />
              </label>

              <label className="flex items-center justify-between gap-3 cursor-pointer p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                <div>
                  <p className="text-xs font-bold text-slate-900">Izinkan Pre-Order Menu</p>
                  <p className="text-[11px] text-slate-500">
                    Tamu bisa pilih makanan saat booking meja.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(formData.reservationAllowPreOrder)}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      reservationAllowPreOrder: e.target.checked,
                    }))
                  }
                  className="w-4 h-4 accent-violet-600"
                />
              </label>

              <label className="flex items-center justify-between gap-3 cursor-pointer p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                <div>
                  <p className="text-xs font-bold text-slate-900">Wajib DP via Midtrans</p>
                  <p className="text-[11px] text-slate-500">
                    Mencegah tamu No-Show (butuh Midtrans toko aktif).
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(formData.reservationRequireDp)}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      reservationRequireDp: e.target.checked,
                    }))
                  }
                  className="w-4 h-4 accent-violet-600"
                />
              </label>

              {formData.reservationRequireDp && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Nominal DP per Reservasi (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={5000}
                    value={formData.reservationDpAmount ?? 50000}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        reservationDpAmount: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Jam Buka</label>
                  <input
                    type="time"
                    value={formData.reservationOpenTime || '10:00'}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        reservationOpenTime: e.target.value || '10:00',
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Jam Tutup</label>
                  <input
                    type="time"
                    value={formData.reservationCloseTime || '21:00'}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        reservationCloseTime: e.target.value || '21:00',
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Durasi Slot per Meja (Menit)
                </label>
                <select
                  value={formData.reservationDurationMinutes ?? 120}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      reservationDurationMinutes: Number(e.target.value) || 120,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-violet-500"
                >
                  <option value={60}>60 menit (1 jam)</option>
                  <option value={90}>90 menit (1,5 jam)</option>
                  <option value={120}>120 menit (2 jam)</option>
                  <option value={180}>180 menit (3 jam)</option>
                </select>
              </div>

              {saveError && (
                <p className="text-xs text-rose-600 font-medium bg-rose-50 p-2.5 rounded-xl">
                  {saveError}
                </p>
              )}

              <button
                type="submit"
                disabled={isOfflineMode || isSaving}
                className="w-full py-2.5 rounded-xl bg-violet-600 text-white text-xs font-bold hover:bg-violet-700 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {isSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isSaved ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                {isSaved ? 'Pengaturan Tersimpan!' : 'Simpan Pengaturan'}
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Manual Reservation Modal */}
      {isManualModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">Input Reservasi Manual</h2>
              <button
                type="button"
                onClick={() => setIsManualModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateManualBooking} className="p-5 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Nama Tamu *</label>
                  <input
                    type="text"
                    required
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder="Contoh: Ibu Rina"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">No. WA *</label>
                  <input
                    type="tel"
                    required
                    value={manualPhone}
                    onChange={(e) => setManualPhone(e.target.value)}
                    placeholder="0812xxxx"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Tanggal</label>
                  <input
                    type="date"
                    min={todayStr}
                    value={manualDate}
                    onChange={(e) => setManualDate(e.target.value || todayStr)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Jam</label>
                  <input
                    type="time"
                    value={manualTime}
                    onChange={(e) => setManualTime(e.target.value || '19:00')}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Pilih Meja</label>
                  <select
                    value={manualTableId}
                    onChange={(e) => setManualTableId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-violet-500"
                  >
                    {availableTablesForManual.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.capacity ? `${t.name} (Maks ${t.capacity} Org)` : t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Jumlah Tamu</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={manualPax}
                    onChange={(e) => setManualPax(Math.max(1, Number(e.target.value) || 2))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  DP Diterima Tunai/Transfer (Rp, Opsional)
                </label>
                <input
                  type="number"
                  min={0}
                  step={5000}
                  value={manualDeposit}
                  onChange={(e) => setManualDeposit(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Catatan</label>
                <input
                  type="text"
                  value={manualNote}
                  onChange={(e) => setManualNote(e.target.value)}
                  placeholder="Contoh: Acara arisan, minta meja pojok"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>

              {manualError && (
                <p className="text-xs text-rose-600 font-medium bg-rose-50 p-2.5 rounded-xl">
                  {manualError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsManualModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingManual}
                  className="px-5 py-2.5 rounded-xl bg-violet-600 text-white text-xs font-bold hover:bg-violet-700 disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isSubmittingManual && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Simpan Reservasi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
