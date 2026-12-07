'use client';

import React from 'react';
import {
  Info,
  CheckCircle2,
  Wifi,
  WifiOff,
  Database,
  Smartphone,
  Printer,
  ShieldCheck,
  Store,
  Layers,
} from 'lucide-react';

interface AboutAppViewProps {
  storeName?: string;
  storeId?: string;
  cloudStatus?: 'connecting' | 'connected' | 'error' | 'offline';
  isOnline?: boolean;
  isPwaInstalled?: boolean;
}

export const AboutAppView: React.FC<AboutAppViewProps> = ({
  storeName,
  storeId,
  cloudStatus = 'connected',
  isOnline = true,
  isPwaInstalled = false,
}) => {
  const isCloudConnected = isOnline && cloudStatus === 'connected';

  const statusBadge = !isOnline || cloudStatus === 'offline'
    ? {
        label: 'Mode Offline',
        detail: 'Transaksi tetap berjalan dan tersimpan aman di perangkat.',
        bg: 'bg-amber-50 border-amber-200 text-amber-800',
        icon: <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />,
      }
    : cloudStatus === 'error'
    ? {
        label: 'Gangguan Sinkronisasi',
        detail: 'Koneksi ke server cloud mengalami kendala sementara.',
        bg: 'bg-rose-50 border-rose-200 text-rose-800',
        icon: <WifiOff className="w-4 h-4 text-rose-600 shrink-0" />,
      }
    : {
        label: 'Terhubung & Sinkron',
        detail: 'Data toko dan transaksi tersinkronisasi ke cloud.',
        bg: 'bg-emerald-50 border-emerald-200 text-emerald-800',
        icon: <Wifi className="w-4 h-4 text-emerald-600 shrink-0" />,
      };

  return (
    <div className="w-full max-w-5xl min-w-0 mx-auto p-3 sm:p-6 lg:p-8 space-y-6 box-border">
      {/* Hero Banner */}
      <div className="bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-700 rounded-3xl p-6 sm:p-8 text-white shadow-xl">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-xs font-semibold">
              <Info className="w-3.5 h-3.5 text-emerald-100" />
              <span>Tentang Aplikasi</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Possify — Sistem Kasir &amp; Operasional Toko
            </h2>
            <p className="text-sm text-emerald-100 leading-relaxed">
              Aplikasi Point of Sale (POS) modern untuk mengelola transaksi kasir, stok bahan baku,
              dapur (KDS), reservasi meja, keuangan, hingga laporan penjualan secara real-time dan
              tetap siap digunakan saat offline.
            </p>
          </div>

          <div className="bg-white/15 backdrop-blur-md border border-white/25 rounded-2xl px-5 py-4 text-left shrink-0 min-w-[180px]">
            <p className="text-[11px] uppercase tracking-wider text-emerald-100 font-semibold">
              Versi Aplikasi
            </p>
            <p className="text-2xl font-black text-white mt-0.5">v0.1.0</p>
            <p className="text-[11px] text-emerald-100 mt-1">
              {isPwaInstalled ? 'Terpasang (Mode Aplikasi)' : 'Berjalan di Browser'}
            </p>
          </div>
        </div>
      </div>

      {/* Info Toko & Status Koneksi */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm">Informasi Toko Aktif</h3>
              <p className="text-[11px] text-slate-500">Identitas workspace yang sedang digunakan</p>
            </div>
          </div>
          <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Nama Toko</span>
              <span className="font-bold text-slate-800 truncate">{storeName || 'Possify Store'}</span>
            </div>
            {storeId && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">ID Toko</span>
                <span className="font-mono text-[11px] text-slate-700 bg-white px-2 py-0.5 rounded border border-slate-200">
                  {storeId}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm">Status Koneksi &amp; Sinkronisasi</h3>
              <p className="text-[11px] text-slate-500">Kondisi jaringan dan penyimpanan data saat ini</p>
            </div>
          </div>
          <div className={`rounded-xl p-3.5 border flex items-start gap-3 text-xs ${statusBadge.bg}`}>
            {statusBadge.icon}
            <div className="space-y-0.5">
              <p className="font-bold">
                {statusBadge.label} {isCloudConnected ? '• Online' : ''}
              </p>
              <p className="opacity-90 leading-relaxed">{statusBadge.detail}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Fitur Utama */}
      <div className="bg-white rounded-2xl p-6 sm:p-8 border border-slate-200 shadow-xs space-y-6">
        <h3 className="font-bold text-slate-900 text-lg flex items-center gap-2">
          <Layers className="w-5 h-5 text-emerald-600" />
          Fitur Utama Possify
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <h4 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Kasir Cepat &amp; Tahan Offline
            </h4>
            <p className="text-slate-600 leading-relaxed">
              Transaksi tetap bisa diproses meski koneksi internet lambat atau terputus. Data akan
              disinkronkan otomatis saat perangkat kembali online.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <h4 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
              <Printer className="w-4 h-4 text-emerald-600" />
              Cetak Struk Thermal 58mm / 80mm
            </h4>
            <p className="text-slate-600 leading-relaxed">
              Mendukung pencetakan struk belanja yang rapi untuk printer thermal kasir maupun
              pengiriman struk digital ke pelanggan.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <h4 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Kontrol Akses Owner &amp; Kasir
            </h4>
            <p className="text-slate-600 leading-relaxed">
              Pemisahan hak akses antara pemilik toko dan kasir, lengkap dengan login PIN/kata
              sandi serta rekap shift (Z-Report).
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <h4 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
              <Smartphone className="w-4 h-4 text-emerald-600" />
              Siap Multi-Perangkat (PWA)
            </h4>
            <p className="text-slate-600 leading-relaxed">
              Dapat diakses dari laptop, tablet, maupun ponsel, dan bisa dipasang ke layar utama
              perangkat seperti aplikasi kasir native.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
