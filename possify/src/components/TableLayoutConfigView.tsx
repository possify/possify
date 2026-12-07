'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  Copy,
  LayoutGrid,
  Loader2,
  Lock,
  MapPin,
  Minus,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import type { StoreSettings, StoreTableConfig } from '../types/pos';
import { UpgradeModal } from './UpgradeModal';

interface TableLayoutConfigViewProps {
  settings: StoreSettings;
  onSaveSettings: (settings: StoreSettings) => void | Promise<any>;
  storeId?: string;
  isOffline?: boolean;
}

const AREA_OPTIONS = [
  'Indoor AC',
  'Dekat Jendela',
  'Semi Outdoor',
  'Outdoor',
  'Ruang VIP / Grup',
  'Bar / Counter',
];

const DEFAULT_TABLE_CONFIGS: StoreTableConfig[] = [
  { id: '01', name: 'Meja 01', capacity: 2, area: 'Indoor AC', isBookable: true },
  { id: '02', name: 'Meja 02', capacity: 4, area: 'Indoor AC', isBookable: true },
  { id: '03', name: 'Meja 03', capacity: 4, area: 'Dekat Jendela', isBookable: true },
  { id: '04', name: 'Meja 04', capacity: 6, area: 'Semi Outdoor', isBookable: true },
  { id: '05', name: 'Meja 05', capacity: 8, area: 'Ruang VIP / Grup', isBookable: true },
  { id: '06', name: 'Meja 06', capacity: 4, area: 'Outdoor', isBookable: true },
];

const TABLE_LAYOUT_MIGRATION_SQL = `-- Jalankan di Supabase SQL Editor proyek CentPOS Anda
ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS store_tables JSONB DEFAULT '[]'::jsonb;`;

export const TableLayoutConfigView: React.FC<TableLayoutConfigViewProps> = ({
  settings,
  onSaveSettings,
  storeId,
  isOffline = false,
}) => {
  const activeStoreId = storeId || 'default-store';
  const isUnlocked = Boolean(settings?.unlockedFeatures?.includes('table_layout_config'));

  const [isDeviceOnline, setIsDeviceOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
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

  const [tables, setTables] = useState<StoreTableConfig[]>(() => {
    if (Array.isArray(settings.storeTables) && settings.storeTables.length > 0) {
      return settings.storeTables;
    }
    return DEFAULT_TABLE_CONFIGS;
  });

  useEffect(() => {
    if (Array.isArray(settings.storeTables) && settings.storeTables.length > 0) {
      setTables(settings.storeTables);
    }
  }, [settings.storeTables]);

  const [selectedArea, setSelectedArea] = useState<string>('Semua');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pendingMigration, setPendingMigration] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);

  // Add Table Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newCapacity, setNewCapacity] = useState(4);
  const [newArea, setNewArea] = useState('Indoor AC');
  const [newBookable, setNewBookable] = useState(true);
  const [addError, setAddError] = useState<string | null>(null);

  const stats = useMemo(() => {
    const totalTables = tables.length;
    const totalSeats = tables.reduce((sum, t) => sum + (Number(t.capacity) || 0), 0);
    const onlineTables = tables.filter((t) => t.isBookable !== false).length;
    const walkInTables = totalTables - onlineTables;
    return { totalTables, totalSeats, onlineTables, walkInTables };
  }, [tables]);

  const areaChips = useMemo(() => {
    const unique = Array.from(new Set(tables.map((t) => t.area).filter(Boolean)));
    return ['Semua', ...unique];
  }, [tables]);

  const filteredTables = useMemo(() => {
    if (selectedArea === 'Semua') return tables;
    return tables.filter((t) => t.area === selectedArea);
  }, [tables, selectedArea]);

  const getNextTableCode = () => {
    const nums = tables
      .map((t) => parseInt(t.id.replace(/\D/g, ''), 10))
      .filter((n) => !Number.isNaN(n));
    const next = (nums.length ? Math.max(...nums) : 0) + 1;
    return String(next).padStart(2, '0');
  };

  const openAddModal = () => {
    const code = getNextTableCode();
    setNewCode(code);
    setNewName(`Meja ${code}`);
    setNewCapacity(4);
    setNewArea('Indoor AC');
    setNewBookable(true);
    setAddError(null);
    setIsAddModalOpen(true);
  };

  const handleAddTable = (e: React.FormEvent) => {
    e.preventDefault();
    const id = newCode.trim();
    const name = newName.trim() || `Meja ${id}`;
    if (!id) {
      setAddError('Kode meja wajib diisi.');
      return;
    }
    if (tables.some((t) => t.id.toLowerCase() === id.toLowerCase())) {
      setAddError(`Kode meja "${id}" sudah ada. Gunakan kode lain.`);
      return;
    }

    const nextTable: StoreTableConfig = {
      id,
      name,
      capacity: Math.max(1, Math.min(50, Math.floor(Number(newCapacity) || 4))),
      area: newArea || 'Indoor AC',
      isBookable: newBookable,
    };
    setTables((prev) => [...prev, nextTable]);
    setHasUnsavedChanges(true);
    setIsAddModalOpen(false);
    setSaveNotice(null);
  };

  const handleAddPreset = (type: 'vip' | 'couple') => {
    const code = getNextTableCode();
    const item: StoreTableConfig =
      type === 'vip'
        ? {
            id: `VIP-${code}`,
            name: `Ruang VIP ${code}`,
            capacity: 10,
            area: 'Ruang VIP / Grup',
            isBookable: true,
          }
        : {
            id: code,
            name: `Meja ${code}`,
            capacity: 2,
            area: 'Dekat Jendela',
            isBookable: true,
          };
    setTables((prev) => [...prev, item]);
    setHasUnsavedChanges(true);
    setSaveNotice(null);
  };

  const updateTableField = <K extends keyof StoreTableConfig>(
    id: string,
    field: K,
    value: StoreTableConfig[K]
  ) => {
    setTables((prev) => prev.map((t) => (t.id === id ? { ...t, [field]: value } : t)));
    setHasUnsavedChanges(true);
    setSaveNotice(null);
  };

  const adjustCapacity = (id: string, delta: number) => {
    setTables((prev) =>
      prev.map((t) =>
        t.id === id
          ? { ...t, capacity: Math.max(1, Math.min(50, (Number(t.capacity) || 4) + delta)) }
          : t
      )
    );
    setHasUnsavedChanges(true);
    setSaveNotice(null);
  };

  const handleDeleteTable = (id: string) => {
    if (tables.length <= 1) {
      setSaveError('Minimal harus tersisa 1 meja di toko.');
      return;
    }
    setTables((prev) => prev.filter((t) => t.id !== id));
    setHasUnsavedChanges(true);
    setSaveNotice(null);
  };

  const handleSaveTables = async () => {
    setIsSaving(true);
    setSaveError(null);
    setSaveNotice(null);

    try {
      const updatedSettings: StoreSettings = {
        ...settings,
        storeTables: tables,
      };

      // Sinkronkan juga nomor meja ke localStorage generator QR Meja agar konsisten
      try {
        localStorage.setItem(
          `centpos_qr_tables_${activeStoreId}`,
          JSON.stringify(tables.map((t) => t.id))
        );
      } catch {}

      if (!isOfflineMode) {
        const res = await fetch('/api/settings', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-store-id': activeStoreId,
          },
          body: JSON.stringify({ ...updatedSettings, storeId: activeStoreId }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Gagal menyimpan konfigurasi meja ke cloud.');
        }
        if (data.tableLayoutPendingMigration) {
          setPendingMigration(true);
        } else {
          setPendingMigration(false);
        }
      }

      await onSaveSettings(updatedSettings);
      setHasUnsavedChanges(false);
      setSaveNotice(
        isOfflineMode
          ? `Tersimpan lokal (${tables.length} meja). Akan otomatis sinkron ke Cloud saat internet menyala.`
          : `Berhasil disimpan! ${tables.length} meja (${stats.totalSeats} kursi) kini sinkron ke QR Meja Kasir & halaman /booking.`
      );
    } catch (err: any) {
      setSaveError(err?.message || 'Gagal menyimpan daftar meja.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopySql = () => {
    navigator.clipboard?.writeText(TABLE_LAYOUT_MIGRATION_SQL).catch(() => {});
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2000);
  };

  // ================= ADD-ON LOCK SCREEN =================
  if (!isUnlocked) {
    return (
      <div className="w-full max-w-4xl min-w-0 mx-auto p-3 sm:p-6 lg:p-8 box-border">
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="bg-gradient-to-br from-indigo-700 via-violet-600 to-purple-700 p-6 sm:p-8 text-white">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-xs font-bold mb-4">
              <Lock className="w-3.5 h-3.5" /> Add-On Premium CentPOS
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              Kelola Meja &amp; Kapasitas
            </h1>
            <p className="text-violet-100 text-sm sm:text-base mt-2 max-w-2xl">
              Atur sendiri jumlah meja, kapasitas kursi per meja (2/4/6/8/10+ orang), zona area
              (Indoor AC, Outdoor, Ruang VIP), dan meja khusus Walk-In — otomatis sinkron ke QR Meja
              Kasir dan halaman Booking Online.
            </p>
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-2xl bg-violet-50/70 border border-violet-100">
                <Users className="w-6 h-6 text-violet-600 mb-2" />
                <h3 className="font-bold text-slate-900 text-sm">Kapasitas Kursi Custom</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Tentukan kapasitas setiap meja agar otomatis tampil di QR Meja Kasir dan memfilter
                  tamu di halaman Booking.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-100">
                <MapPin className="w-6 h-6 text-indigo-600 mb-2" />
                <h3 className="font-bold text-slate-900 text-sm">Label Area &amp; Zona</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Kelompokkan meja ke area Indoor AC, Dekat Jendela, Outdoor, atau Ruang VIP/Grup.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-100">
                <Sparkles className="w-6 h-6 text-emerald-600 mb-2" />
                <h3 className="font-bold text-slate-900 text-sm">Kontrol Booking vs Walk-In</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Tentukan meja mana yang dibuka untuk reservasi online dan mana yang khusus tamu
                  datang langsung.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase">Aktifkan Sekali Bayar</p>
                <p className="text-lg font-black text-slate-900">Modul Kelola Meja &amp; Kapasitas</p>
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
              new Set([...(settings.unlockedFeatures || []), 'table_layout_config'])
            );
            onSaveSettings({ ...settings, unlockedFeatures: unlocked });
          }}
          settings={settings}
          storeName={settings?.storeName}
          featureCode="table_layout_config"
          featureTitle="Kelola Meja & Kapasitas"
          featureDescription="Tambah/hapus meja, atur kapasitas kursi, zona area, dan ketersediaan booking online — sinkron otomatis ke QR Meja Kasir & /booking."
          featureBenefits={[
            'Tambah, ubah nama, dan hapus meja toko tanpa batas',
            'Atur kapasitas kursi per meja (tampil di QR Meja Kasir & filter otomatis di /booking)',
            'Kelompokkan meja per zona/area (Indoor AC, Outdoor, VIP, Bar)',
            'Kontrol meja khusus Walk-In vs tersedia untuk Booking Online',
          ]}
        />
      </div>
    );
  }

  return (
    <div className="w-full max-w-6xl min-w-0 mx-auto p-3 sm:p-6 lg:p-8 box-border space-y-5">
      {/* Header & Summary Card */}
      <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-violet-700 bg-violet-50 border border-violet-200 px-2.5 py-1 rounded-full">
                <LayoutGrid className="w-3.5 h-3.5" /> Sinkron: QR Meja Kasir • Booking /booking
              </span>
              {isOfflineMode && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 border border-rose-200">
                  <WifiOff className="w-3 h-3" /> Mode Offline
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-2">
              Kelola Meja &amp; Kapasitas
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Atur jumlah meja, kapasitas kursi per meja, zona area, dan meja yang tampil di Booking Online.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openAddModal}
              className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold shadow-sm flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Tambah Meja
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSaveTables}
              className={`px-4 py-2.5 rounded-xl text-white text-xs font-bold shadow-sm flex items-center gap-1.5 transition-colors ${
                hasUnsavedChanges
                  ? 'bg-emerald-600 hover:bg-emerald-700 ring-2 ring-emerald-500/30'
                  : 'bg-slate-900 hover:bg-slate-800'
              } disabled:opacity-50`}
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              {hasUnsavedChanges ? 'Simpan Perubahan *' : 'Simpan ke Cloud'}
            </button>
          </div>
        </div>

        {/* Stat Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5">
            <p className="text-[11px] font-semibold text-slate-500">Total Meja</p>
            <p className="text-2xl font-black text-slate-900 mt-0.5">
              {stats.totalTables}{' '}
              <span className="text-xs font-semibold text-slate-400">meja</span>
            </p>
          </div>
          <div className="bg-violet-50/70 border border-violet-200/70 rounded-2xl p-3.5">
            <p className="text-[11px] font-semibold text-violet-700">Total Kapasitas</p>
            <p className="text-2xl font-black text-violet-800 mt-0.5">
              {stats.totalSeats}{' '}
              <span className="text-xs font-semibold text-violet-500">kursi</span>
            </p>
          </div>
          <div className="bg-emerald-50/70 border border-emerald-200/70 rounded-2xl p-3.5">
            <p className="text-[11px] font-semibold text-emerald-700">Aktif di /booking</p>
            <p className="text-2xl font-black text-emerald-800 mt-0.5">
              {stats.onlineTables}{' '}
              <span className="text-xs font-semibold text-emerald-500">meja</span>
            </p>
          </div>
          <div className="bg-amber-50/70 border border-amber-200/70 rounded-2xl p-3.5">
            <p className="text-[11px] font-semibold text-amber-700">Khusus Walk-In</p>
            <p className="text-2xl font-black text-amber-800 mt-0.5">
              {stats.walkInTables}{' '}
              <span className="text-xs font-semibold text-amber-600">meja</span>
            </p>
          </div>
        </div>
      </div>

      {/* Pending SQL Migration Banner */}
      {pendingMigration && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Kolom Supabase `store_tables` Belum Dijalankan</p>
              <p className="text-amber-800 mt-0.5">
                Salin SQL ini dan jalankan sekali di Supabase SQL Editor agar konfigurasi meja tersinkron ke halaman publik `/booking` dan perangkat lain.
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

      {/* Feedback / Error Banner */}
      {saveNotice && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-emerald-800 text-xs sm:text-sm font-medium flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{saveNotice}</span>
          </div>
          <button type="button" onClick={() => setSaveNotice(null)}>
            <X className="w-4 h-4 text-emerald-600" />
          </button>
        </div>
      )}

      {saveError && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-rose-700 text-xs sm:text-sm font-medium flex items-center justify-between gap-2">
          <span>{saveError}</span>
          <button type="button" onClick={() => setSaveError(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter & Quick Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {areaChips.map((area) => (
            <button
              key={area}
              type="button"
              onClick={() => setSelectedArea(area)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                selectedArea === area
                  ? 'bg-violet-600 text-white border-violet-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {area}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleAddPreset('vip')}
            className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-violet-50 hover:border-violet-300 text-xs font-bold text-slate-700"
          >
            + Preset Ruang VIP (10 Org)
          </button>
          <button
            type="button"
            onClick={() => handleAddPreset('couple')}
            className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-violet-50 hover:border-violet-300 text-xs font-bold text-slate-700"
          >
            + Preset Meja Berdua (2 Org)
          </button>
        </div>
      </div>

      {/* Editable Table Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredTables.map((t) => (
          <div
            key={t.id}
            className={`bg-white rounded-3xl border p-4 shadow-sm space-y-3.5 transition-colors ${
              t.isBookable !== false
                ? 'border-slate-200/90'
                : 'border-amber-200 bg-amber-50/20'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div
                  className={`w-10 h-10 rounded-2xl font-black text-xs flex items-center justify-center shrink-0 ${
                    t.isBookable !== false
                      ? 'bg-violet-100 text-violet-700'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {t.id}
                </div>
                <div className="min-w-0 flex-1">
                  <input
                    type="text"
                    value={t.name}
                    onChange={(e) => updateTableField(t.id, 'name', e.target.value)}
                    className="w-full font-extrabold text-sm text-slate-900 bg-transparent border-b border-transparent hover:border-slate-300 focus:border-violet-500 focus:outline-none py-0.5"
                  />
                  <p className="text-[11px] text-slate-400">Kode Meja: {t.id}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteTable(t.id)}
                title="Hapus meja"
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>

            {/* Kapasitas Kursi */}
            <div className="flex items-center justify-between bg-slate-50 border border-slate-200/70 rounded-2xl px-3 py-2">
              <span className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-violet-600" /> Kapasitas
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => adjustCapacity(t.id, -1)}
                  className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-14 text-center text-sm font-black text-violet-700">
                  {t.capacity} Org
                </span>
                <button
                  type="button"
                  onClick={() => adjustCapacity(t.id, 1)}
                  className="w-7 h-7 rounded-lg bg-violet-600 hover:bg-violet-700 flex items-center justify-center text-white"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Area Selector */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-600 flex items-center gap-1.5 shrink-0">
                <MapPin className="w-3.5 h-3.5 text-slate-400" /> Area
              </span>
              <select
                value={AREA_OPTIONS.includes(t.area) ? t.area : AREA_OPTIONS[0]}
                onChange={(e) => updateTableField(t.id, 'area', e.target.value)}
                className="flex-1 max-w-[190px] px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-violet-500"
              >
                {AREA_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            {/* Toggle Booking Online */}
            <label className="flex items-center justify-between pt-2.5 border-t border-slate-100 cursor-pointer">
              <span
                className={`text-xs font-bold ${
                  t.isBookable !== false ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {t.isBookable !== false ? '✓ Tampil di Booking Online' : '🔒 Khusus Walk-In (Kasir)'}
              </span>
              <input
                type="checkbox"
                checked={t.isBookable !== false}
                onChange={(e) => updateTableField(t.id, 'isBookable', e.target.checked)}
                className="w-4 h-4 accent-violet-600"
              />
            </label>
          </div>
        ))}
      </div>

      {/* Add Table Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">Tambah Meja Baru</h2>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddTable} className="p-5 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Kode *</label>
                  <input
                    type="text"
                    required
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value)}
                    placeholder="07"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-bold text-slate-600 mb-1">Nama Meja *</label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Meja 07 / VIP B"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Kapasitas Kursi *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    required
                    value={newCapacity}
                    onChange={(e) => setNewCapacity(Math.max(1, Number(e.target.value) || 4))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Area / Zona</label>
                  <select
                    value={newArea}
                    onChange={(e) => setNewArea(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
                  >
                    {AREA_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div>
                  <p className="text-xs font-bold text-slate-900">Bisa Dibooking Online (/booking)</p>
                  <p className="text-[11px] text-slate-500">
                    Matikan jika meja ini khusus untuk tamu walk-in.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={newBookable}
                  onChange={(e) => setNewBookable(e.target.checked)}
                  className="w-4 h-4 accent-violet-600"
                />
              </label>

              {addError && (
                <p className="text-xs text-rose-600 font-medium bg-rose-50 p-2.5 rounded-xl">
                  {addError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold"
                >
                  Tambah Meja
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
