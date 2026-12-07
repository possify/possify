'use client';

import React, { useState, useEffect } from 'react';
import {
  CreditCard,
  Lock,
  Sparkles,
  Check,
  Save,
  ArrowUpCircle,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { StoreSettings } from '../types/pos';
import { StoreMidtransCard } from './StoreMidtransCard';
import { UpgradeModal } from './UpgradeModal';
import { AccordionCard } from './AccordionCard';

interface QrTableOrderViewProps {
  settings: StoreSettings;
  onSaveSettings: (settings: StoreSettings) => void | Promise<any>;
  storeId?: string;
}

export const QrTableOrderView: React.FC<QrTableOrderViewProps> = ({
  settings,
  onSaveSettings,
  storeId,
}) => {
  const isUnlocked = Boolean(
    settings?.unlockedFeatures?.includes('qr_table_order')
  );

  const [formData, setFormData] = useState<StoreSettings>(settings);
  const [isSaved, setIsSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [isMidtransOpen, setIsMidtransOpen] = useState(true);

  useEffect(() => {
    setFormData(settings);
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveError(null);
    setIsSaved(false);

    try {
      const nextSettings: StoreSettings = {
        ...formData,
        hasMidtransServerKey:
          Boolean(formData.midtransServerKey?.trim()) ||
          Boolean(formData.hasMidtransServerKey),
      };
      const result = await onSaveSettings(nextSettings);
      if (result && result.ok === false) {
        throw new Error(result.error || 'Gagal menyimpan pengaturan ke Supabase.');
      }
      if (result?.data?.midtransPendingMigration) {
        throw new Error(
          'Kolom Midtrans di tabel store_settings Supabase belum ada. Jalankan migrasi SQL 20261129030000 terlebih dahulu.'
        );
      }
      setIsSaved(true);
      setTimeout(() => setIsSaved(false), 2500);
    } catch (err: any) {
      setSaveError(err?.message || 'Gagal menyimpan konfigurasi Midtrans ke cloud.');
    } finally {
      setIsSaving(false);
    }
  };

  if (!isUnlocked) {
    return (
      <div className="w-full max-w-3xl min-w-0 mx-auto p-3 sm:p-6 lg:p-8">
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 text-center space-y-5">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
            <Lock className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Fitur Add-On Premium</span>
            </span>
            <h2 className="text-xl font-extrabold text-slate-900">
              Pembayaran Mandiri
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 max-w-lg mx-auto leading-relaxed">
              Hubungkan akun Midtrans milik toko Anda agar pelanggan dapat membayar langsung via QRIS, E-Wallet, atau Virtual Account ke rekening toko.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-left max-w-md mx-auto space-y-2 text-xs text-slate-700">
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Hubungkan akun Midtrans toko Anda sendiri (dana langsung masuk ke toko)</span>
            </div>
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Pembayaran QRIS, E-Wallet, dan Virtual Account otomatis</span>
            </div>
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Halaman pemesanan pelanggan (`/order`) tanpa login</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsUpgradeModalOpen(true)}
            className="inline-flex items-center gap-2 px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow-md transition-all active:scale-95"
          >
            <ArrowUpCircle className="w-4 h-4" />
            <span>Aktifkan Add-On Pembayaran Mandiri</span>
          </button>
        </div>

        <UpgradeModal
          isOpen={isUpgradeModalOpen}
          onClose={() => setIsUpgradeModalOpen(false)}
          onUnlock={() => {
            const unlocked = Array.from(
              new Set([...(settings.unlockedFeatures || []), 'qr_table_order'])
            );
            onSaveSettings({ ...settings, unlockedFeatures: unlocked });
          }}
          settings={settings}
          storeName={settings?.storeName}
          featureCode="qr_table_order"
          featureTitle="Pembayaran Mandiri"
          featureDescription="Hubungkan akun Midtrans toko Anda untuk menerima pembayaran QRIS, E-Wallet, dan Virtual Account langsung ke rekening toko."
          featureBenefits={[
            'Integrasi Midtrans Mandiri per toko (QRIS, E-Wallet, Virtual Account)',
            'Pembayaran otomatis terkonfirmasi ke pesanan kasir & dapur',
            'Halaman menu & checkout pelanggan (/order) tanpa perlu login',
          ]}
        />
      </div>
    );
  }

  return (
    <div className="w-full max-w-4xl min-w-0 mx-auto p-3 sm:p-6 lg:p-8 space-y-4">
      {/* Header */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
            <CreditCard className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-600" />
            Pembayaran Mandiri
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Atur akun Midtrans toko Anda agar pelanggan dapat memesan dan membayar langsung dari meja
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
          {isSaved && (
            <span className="flex items-center gap-1.5 bg-emerald-100 text-emerald-800 px-3 py-1.5 rounded-xl text-xs font-bold">
              <Check className="w-4 h-4" />
              Tersimpan!
            </span>
          )}
        </div>
      </div>

      {/* 1. Pengaturan Midtrans Toko */}
      <AccordionCard
        title="1. Pengaturan Midtrans Toko"
        subtitle="Kunci API Midtrans, Environment, Webhook & Tes Koneksi"
        icon={<CreditCard className="w-5 h-5 text-emerald-600" />}
        badge={
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
              formData.enableTableOnlinePayment
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-slate-50 text-slate-500 border-slate-200'
            }`}
          >
            {formData.enableTableOnlinePayment
              ? `Aktif • ${formData.midtransIsProduction ? 'Production' : 'Sandbox'}`
              : 'Nonaktif'}
          </span>
        }
        isOpen={isMidtransOpen}
        onToggle={() => setIsMidtransOpen((prev) => !prev)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {saveError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{saveError}</span>
            </div>
          )}

          <StoreMidtransCard
            formData={formData}
            setFormData={setFormData}
            storeId={storeId}
          />

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSaving}
              className="flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow-md active:scale-95 transition-all disabled:opacity-50"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{isSaving ? 'Menyimpan ke Cloud...' : 'Simpan Konfigurasi Midtrans'}</span>
            </button>
          </div>
        </form>
      </AccordionCard>
    </div>
  );
};
