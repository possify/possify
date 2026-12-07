'use client';

import React, { useState } from 'react';
import { Lock, CreditCard, LogOut, RefreshCw, ShieldCheck, CalendarClock } from 'lucide-react';
import { AuthUser, StoreSettings } from '../types/pos';
import { UpgradeModal } from './UpgradeModal';
import { SUBSCRIPTION_PLANS, SubscriptionPlanOption } from '../lib/subscriptionPlans';

interface SubscriptionLockScreenProps {
  currentUser: AuthUser;
  settings: StoreSettings;
  expiresAt: string | null;
  onRenewed: () => void;
  onRefreshStatus: () => Promise<void> | void;
  onLogout: () => void;
}

export const SubscriptionLockScreen: React.FC<SubscriptionLockScreenProps> = ({
  currentUser,
  settings,
  expiresAt,
  onRenewed,
  onRefreshStatus,
  onLogout,
}) => {
  const [isUpgradeOpen, setIsUpgradeOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlanOption>(SUBSCRIPTION_PLANS[0]);
  const [isChecking, setIsChecking] = useState(false);

  const isOwner = currentUser?.role === 'owner';
  const formattedExpiry = expiresAt
    ? new Date(expiresAt).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : '-';

  const handleRefresh = async () => {
    setIsChecking(true);
    try {
      await onRefreshStatus();
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-100">
        <div className="bg-gradient-to-br from-amber-500 via-orange-500 to-rose-600 p-6 text-white text-center space-y-2">
          <div className="w-14 h-14 bg-white/20 backdrop-blur-md rounded-2xl mx-auto flex items-center justify-center shadow-inner border border-white/25">
            <Lock className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-lg font-extrabold tracking-tight">
            Masa Aktif Toko Berakhir
          </h1>
          <p className="text-xs text-white/90">
            {settings.storeName || 'Toko CentPOS'}
          </p>
        </div>

        <div className="p-6 space-y-5 text-xs">
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 flex items-center gap-1.5">
                <CalendarClock className="w-4 h-4 text-amber-600" />
                <span>Berakhir pada</span>
              </span>
              <span className="font-bold text-slate-900">{formattedExpiry}</span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed pt-1 border-t border-slate-200">
              {isOwner
                ? 'Masa gratis 1 bulan / langganan bulanan Anda telah habis. Perpanjang 1 bulan berikutnya agar kasir dapat beroperasi kembali.'
                : 'Masa aktif toko ini telah berakhir. Silakan hubungi Pemilik Toko (Owner) untuk melakukan perpanjangan langganan.'}
            </p>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              Semua data produk, bahan baku, dan laporan transaksi Anda tetap tersimpan aman di cloud.
            </span>
          </div>

          <div className="space-y-2.5">
            {isOwner && (
              <>
                <div className="space-y-1.5">
                  <span className="block text-[11px] font-bold text-slate-600">
                    Pilih Paket Perpanjangan:
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {SUBSCRIPTION_PLANS.map((plan) => {
                      const active = selectedPlan.code === plan.code;
                      return (
                        <button
                          key={plan.code}
                          type="button"
                          onClick={() => setSelectedPlan(plan)}
                          className={`p-2.5 rounded-xl border text-left transition-all relative ${
                            active
                              ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-500/30'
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
                </div>

                <button
                  type="button"
                  onClick={() => setIsUpgradeOpen(true)}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow-md flex items-center justify-center gap-2 transition-all active:scale-95"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>Perpanjang Masa Aktif ({selectedPlan.label})</span>
                </button>
              </>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isChecking}
                onClick={handleRefresh}
                className="py-2.5 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
                <span>Cek Ulang Status</span>
              </button>

              <button
                type="button"
                onClick={onLogout}
                className="py-2.5 px-3 rounded-xl border border-rose-200 hover:bg-rose-50 text-rose-600 font-bold flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {isOwner && (
        <UpgradeModal
          isOpen={isUpgradeOpen}
          onClose={() => setIsUpgradeOpen(false)}
          onUnlock={onRenewed}
          settings={settings}
          storeName={settings?.storeName}
          featureCode={selectedPlan.code}
          featureTitle={selectedPlan.title}
          featureDescription={selectedPlan.description}
          featureBenefits={[
            `Akses penuh menu Kasir (POS), Manajemen Produk, dan Laporan Penjualan selama ${selectedPlan.shortLabel}`,
            'Sinkronisasi cloud Supabase otomatis tetap aktif tanpa gangguan',
            'Seluruh data transaksi, produk, dan pengaturan toko tetap terjaga',
          ]}
        />
      )}
    </div>
  );
};
