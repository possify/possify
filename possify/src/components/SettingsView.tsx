'use client';

import React, { useState, useRef } from 'react';
import { 
  Settings, 
  Store, 
  FileText, 
  Check, 
  RotateCcw, 
  Save, 
  ShieldCheck,
  Receipt,
  QrCode,
  Upload,
  Trash2,
  WifiOff,
  Printer,
  Bluetooth,
  Usb,
  Loader2,
  Users,
  Clock
} from 'lucide-react';
import { AuthUser, StoreSettings } from '../types/pos';
import { TeamUsersCard } from './TeamUsersCard';
import { AccordionCard } from './AccordionCard';
import { useDialog } from './DialogProvider';
import {
  connectEscPosPrinter,
  disconnectEscPosPrinter,
  getEscPosPrinterStatus,
  getLocalPrinterPrefs,
  LocalPrinterPrefs,
  printEscPosTestPage,
  saveLocalPrinterPrefs,
  EscPosStatus,
} from '../lib/escposPrinter';

interface SettingsViewProps {
  settings: StoreSettings;
  onSaveSettings: (settings: StoreSettings) => void;
  onResetData: () => void;
  currentUser?: AuthUser | null;
  storeId?: string;
  isOffline?: boolean;
}

type SettingsSectionKey = 'identity' | 'tax' | 'printer' | 'qris' | 'shift' | 'team';

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onSaveSettings,
  onResetData,
  currentUser,
  storeId,
  isOffline = false,
}) => {
  const { showAlert } = useDialog();
  const [isDeviceOnline, setIsDeviceOnline] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  });

  React.useEffect(() => {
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
  const [formData, setFormData] = useState<StoreSettings>({ ...settings });
  const [isSaved, setIsSaved] = useState(false);

  React.useEffect(() => {
    setFormData(settings);
  }, [settings]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [printerPrefs, setPrinterPrefs] = useState<LocalPrinterPrefs>(() =>
    getLocalPrinterPrefs()
  );
  const [printerStatus, setPrinterStatus] = useState<EscPosStatus>(() =>
    getEscPosPrinterStatus(1)
  );
  const [isConnectingPrinter, setIsConnectingPrinter] = useState(false);
  const [isTestingPrinter, setIsTestingPrinter] = useState(false);
  const [printerError, setPrinterError] = useState<string | null>(null);
  const [printer2Status, setPrinter2Status] = useState<EscPosStatus>(() =>
    getEscPosPrinterStatus(2)
  );
  const [isConnectingPrinter2, setIsConnectingPrinter2] = useState(false);
  const [isTestingPrinter2, setIsTestingPrinter2] = useState(false);
  const [printer2Error, setPrinter2Error] = useState<string | null>(null);
  const [openSections, setOpenSections] = useState<Record<SettingsSectionKey, boolean>>({
    identity: true,
    tax: false,
    printer: false,
    qris: false,
    shift: false,
    team: false,
  });

  const toggleSection = (key: SettingsSectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleAllSections = (expand: boolean) => {
    setOpenSections({
      identity: expand,
      tax: expand,
      printer: expand,
      qris: expand,
      shift: expand,
      team: expand,
    });
  };

  const updatePrinterPrefs = (patch: Partial<LocalPrinterPrefs>) => {
    const next = { ...printerPrefs, ...patch };
    setPrinterPrefs(next);
    saveLocalPrinterPrefs(next);
    setFormData((prev) => ({
      ...prev,
      printMode: next.printMode,
      printerConnection: next.printerConnection,
      autoPrintReceipt: next.autoPrintReceipt,
      autoOpenCashDrawer: next.autoOpenCashDrawer,
      autoCutReceipt: next.autoCutReceipt,
    }));
  };

  const handleConnectPrinter = async () => {
    setPrinterError(null);
    setIsConnectingPrinter(true);
    try {
      const status = await connectEscPosPrinter(printerPrefs.printerConnection);
      setPrinterStatus(status);
    } catch (err: any) {
      if (err?.name !== 'NotFoundError') {
        setPrinterError(err?.message || 'Gagal menghubungkan ke printer thermal.');
      }
    } finally {
      setIsConnectingPrinter(false);
    }
  };

  const handleDisconnectPrinter = async () => {
    await disconnectEscPosPrinter();
    setPrinterStatus(getEscPosPrinterStatus());
  };

  const handleTestPrint = async () => {
    setPrinterError(null);
    setIsTestingPrinter(true);
    try {
      await printEscPosTestPage(formData, printerPrefs, 1);
      void showAlert({
        title: 'Tes Cetak Berhasil',
        message: 'Struk uji coba berhasil dikirim langsung ke printer thermal #1.',
        variant: 'info',
      });
    } catch (err: any) {
      setPrinterError(err?.message || 'Gagal mengirim tes cetak ke printer.');
    } finally {
      setIsTestingPrinter(false);
    }
  };

  const handleConnectPrinter2 = async () => {
    setPrinter2Error(null);
    setIsConnectingPrinter2(true);
    try {
      const connType = printerPrefs.printer2Connection || 'usb';
      const status = await connectEscPosPrinter(connType, 2);
      setPrinter2Status(status);
    } catch (err: any) {
      if (err?.name !== 'NotFoundError') {
        setPrinter2Error(err?.message || 'Gagal menghubungkan ke printer thermal #2.');
      }
    } finally {
      setIsConnectingPrinter2(false);
    }
  };

  const handleDisconnectPrinter2 = async () => {
    await disconnectEscPosPrinter(2);
    setPrinter2Status(getEscPosPrinterStatus(2));
  };

  const handleTestPrint2 = async () => {
    setPrinter2Error(null);
    setIsTestingPrinter2(true);
    try {
      await printEscPosTestPage(formData, printerPrefs, 2);
      void showAlert({
        title: 'Tes Cetak Berhasil',
        message: 'Struk uji coba berhasil dikirim langsung ke printer thermal #2.',
        variant: 'info',
      });
    } catch (err: any) {
      setPrinter2Error(err?.message || 'Gagal mengirim tes cetak ke printer #2.');
    } finally {
      setIsTestingPrinter2(false);
    }
  };

  const handleQrisUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      void showAlert({
        title: 'Format File Tidak Didukung',
        message: 'Harap pilih file gambar (PNG, JPG, atau WebP).',
        variant: 'warning',
      });
      return;
    }

    if (file.size > 3 * 1024 * 1024) {
      void showAlert({
        title: 'Ukuran Terlalu Besar',
        message: 'Ukuran gambar terlalu besar (maksimal 3 MB).',
        variant: 'warning',
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFormData((prev) => ({ ...prev, qrisImage: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveQris = () => {
    setFormData((prev) => ({ ...prev, qrisImage: '' }));
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveLocalPrinterPrefs(printerPrefs);
    // Gabungkan dengan settings terbaru agar field dari tab lain (seperti Midtrans / QR Order / Meja) tidak tertimpa nilai lama
    onSaveSettings({
      ...settings,
      ...formData,
      midtransMerchantId: settings.midtransMerchantId ?? formData.midtransMerchantId,
      midtransClientKey: settings.midtransClientKey ?? formData.midtransClientKey,
      hasMidtransServerKey: settings.hasMidtransServerKey ?? formData.hasMidtransServerKey,
      midtransServerKeyMasked:
        settings.midtransServerKeyMasked ?? formData.midtransServerKeyMasked,
      enableTableOnlinePayment:
        settings.enableTableOnlinePayment ?? formData.enableTableOnlinePayment,
      midtransIsProduction: settings.midtransIsProduction ?? formData.midtransIsProduction,
    });
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2500);
  };

  return (
    <div className="w-full max-w-4xl min-w-0 mx-auto p-3 sm:p-6 lg:p-8 space-y-4 sm:space-y-6 box-border">
      {/* Header */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
            <Settings className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-600 shrink-0" />
            <span className="truncate">Pengaturan Toko & Kasir</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Konfigurasi identitas toko, format struk, dan persentase pajak PPN
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => toggleAllSections(true)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition-colors"
          >
            Buka Semua
          </button>
          <button
            type="button"
            onClick={() => toggleAllSections(false)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition-colors"
          >
            Tutup Semua
          </button>
          {isSaved && (
            <span className="flex items-center gap-1.5 bg-emerald-100 text-emerald-800 px-3 py-1.5 rounded-xl text-xs font-bold animate-in fade-in">
              <Check className="w-4 h-4 shrink-0" />
              {isOfflineMode ? 'Tersimpan di Perangkat (Antrean Cloud)' : 'Tersimpan ke Cloud!'}
            </span>
          )}
        </div>
      </div>

      {/* Offline Alert Banner */}
      {isOfflineMode && (
        <div className="flex items-center gap-2.5 p-3.5 bg-amber-50 border border-amber-200 rounded-2xl text-amber-900 text-xs font-medium">
          <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
          <div className="flex-1 min-w-0 leading-snug">
            <span>
              <b>Mode Offline:</b> Pengaturan yang Anda ubah akan langsung aktif di perangkat kasir ini dan disimpan ke antrean lokal. Begitu perangkat terhubung kembali ke internet, pengaturan akan otomatis disinkronkan ke database cloud.
            </span>
          </div>
        </div>
      )}

      <form id="settings-form" onSubmit={handleSubmit} className="space-y-3 sm:space-y-4 min-w-0">
        {/* 1. Identitas Toko */}
        <AccordionCard
          title="1. Identitas Toko"
          subtitle={`${formData.storeName || 'Toko'} • ${formData.paperSize}`}
          icon={<Store className="w-5 h-5 text-emerald-600" />}
          isOpen={openSections.identity}
          onToggle={() => toggleSection('identity')}
        >

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs min-w-0">
            <div className="min-w-0">
              <label className="block font-semibold text-slate-700 mb-1">Nama Toko *</label>
              <input
                type="text"
                required
                value={formData.storeName}
                onChange={(e) => setFormData({ ...formData, storeName: e.target.value })}
                className="w-full min-w-0 max-w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
              />
            </div>

            <div className="min-w-0">
              <label className="block font-semibold text-slate-700 mb-1">Nama Kasir Utama</label>
              <input
                type="text"
                value={formData.cashierName}
                onChange={(e) => setFormData({ ...formData, cashierName: e.target.value })}
                className="w-full min-w-0 max-w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
              />
            </div>

            <div className="min-w-0">
              <label className="block font-semibold text-slate-700 mb-1">No. Telepon / WhatsApp</label>
              <input
                type="text"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="w-full min-w-0 max-w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
              />
            </div>

            <div className="min-w-0">
              <label className="block font-semibold text-slate-700 mb-1">Jenis Usaha (Filter Add-On)</label>
              <select
                value={formData.businessType || 'general'}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    businessType: e.target.value as 'general' | 'retail' | 'fnb' | 'wholesale',
                  })
                }
                className="w-full min-w-0 max-w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
              >
                <option value="general">Semua Jenis / Fleksibel</option>
                <option value="retail">Retail / Warung / Minimarket</option>
                <option value="fnb">Kafe / Restoran / F&amp;B</option>
                <option value="wholesale">Grosir / Agen / Distributor</option>
              </select>
            </div>

            <div className="min-w-0">
              <label className="block font-semibold text-slate-700 mb-1">Ukuran Kertas Thermal</label>
              <select
                value={formData.paperSize}
                onChange={(e) =>
                  setFormData({ ...formData, paperSize: e.target.value as '58mm' | '80mm' })
                }
                className="w-full min-w-0 max-w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
              >
                <option value="58mm">58 mm (Standard Mobile / Bluetooth)</option>
                <option value="80mm">80 mm (Desktop Thermal Printer)</option>
              </select>
            </div>

            <div className="sm:col-span-2 min-w-0">
              <label className="block font-semibold text-slate-700 mb-1">Alamat Toko</label>
              <input
                type="text"
                value={formData.address}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                className="w-full min-w-0 max-w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
              />
            </div>
          </div>
        </AccordionCard>

        {/* 2. Pajak & Struk */}
        <AccordionCard
          title="2. Pajak & Format Struk Belanja"
          subtitle="PPN & catatan penutup struk"
          icon={<Receipt className="w-5 h-5 text-emerald-600" />}
          badge={
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                formData.enableTax
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-50 text-slate-500 border-slate-200'
              }`}
            >
              {formData.enableTax ? `PPN ${formData.taxPercent}%` : 'PPN Nonaktif'}
            </span>
          }
          isOpen={openSections.tax}
          onToggle={() => toggleSection('tax')}
        >

          <div className="space-y-4 text-xs min-w-0">
            <div className="flex items-center justify-between gap-3 p-3.5 bg-slate-50 rounded-xl border border-slate-200">
              <div className="min-w-0">
                <span className="font-bold text-slate-900 text-sm block">Aktifkan PPN / Pajak</span>
                <span className="text-slate-500 text-xs">
                  Hitung pajak otomatis pada total transaksi di kasir
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={formData.enableTax}
                  onChange={(e) => setFormData({ ...formData, enableTax: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>

            {formData.enableTax && (
              <div className="min-w-0">
                <label className="block font-semibold text-slate-700 mb-1">
                  Persentase Pajak (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={formData.taxPercent}
                  onChange={(e) => setFormData({ ...formData, taxPercent: Number(e.target.value) })}
                  className="w-32 max-w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm font-bold text-emerald-700"
                />
              </div>
            )}

            <div className="min-w-0">
              <label className="block font-semibold text-slate-700 mb-1">
                Catatan Penutup Struk (Footer Message)
              </label>
              <textarea
                rows={3}
                value={formData.receiptFooter}
                onChange={(e) => setFormData({ ...formData, receiptFooter: e.target.value })}
                className="w-full min-w-0 max-w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
              />
            </div>
          </div>
        </AccordionCard>

        {/* 3. Printer Thermal & Direct Print (ESC/POS) */}
        <AccordionCard
          title="3. Printer Thermal & Direct Print (ESC/POS)"
          subtitle="Mode cetak, koneksi USB/Bluetooth, auto-cetak & laci kasir"
          icon={<Printer className="w-5 h-5 text-emerald-600" />}
          badge={
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                printerStatus.connected
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
            >
              {printerStatus.connected
                ? `Terhubung: ${printerStatus.printerName}`
                : printerPrefs.printMode === 'escpos'
                ? 'Direct ESC/POS'
                : 'Browser Print'}
            </span>
          }
          isOpen={openSections.printer}
          onToggle={() => toggleSection('printer')}
        >
          <div className="space-y-4 text-xs min-w-0">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div>
                    <span className="font-bold text-slate-900 text-xs sm:text-sm block">
                      Mode Cetak Struk
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Pilih cetak via dialog browser atau langsung ke printer USB / Bluetooth
                    </span>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                    printerStatus.connected
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-50 text-slate-500 border-slate-200'
                  }`}
                >
                  {printerStatus.connected
                    ? `Terhubung: ${printerStatus.printerName}`
                    : 'Belum Terhubung'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => updatePrinterPrefs({ printMode: 'browser' })}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    printerPrefs.printMode === 'browser'
                      ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-500/20'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="font-bold text-slate-900 text-xs">Browser Print (Default)</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Memakai dialog cetak bawaan browser
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => updatePrinterPrefs({ printMode: 'escpos' })}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    printerPrefs.printMode === 'escpos'
                      ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-500/20'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="font-bold text-slate-900 text-xs">Direct Print ESC/POS</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Cetak langsung 1-klik ke printer thermal
                  </div>
                </button>
              </div>

              {printerPrefs.printMode === 'escpos' && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-700 text-xs">
                      Jenis Koneksi Printer:
                    </span>
                    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                      <button
                        type="button"
                        onClick={() => updatePrinterPrefs({ printerConnection: 'usb' })}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 ${
                          printerPrefs.printerConnection === 'usb'
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <Usb className="w-3.5 h-3.5" />
                        <span>USB (PC / OTG)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => updatePrinterPrefs({ printerConnection: 'bluetooth' })}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 ${
                          printerPrefs.printerConnection === 'bluetooth'
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <Bluetooth className="w-3.5 h-3.5" />
                        <span>Bluetooth (Android)</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!printerStatus.connected ? (
                      <button
                        type="button"
                        disabled={isConnectingPrinter}
                        onClick={handleConnectPrinter}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5"
                      >
                        {isConnectingPrinter ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Menghubungkan...</span>
                          </>
                        ) : (
                          <>
                            <Printer className="w-3.5 h-3.5" />
                            <span>Hubungkan Printer</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleDisconnectPrinter}
                        className="px-3.5 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-xs font-bold"
                      >
                        Putuskan Koneksi
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={!printerStatus.connected || isTestingPrinter}
                      onClick={handleTestPrint}
                      className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700 text-xs font-bold flex items-center gap-1.5"
                    >
                      {isTestingPrinter ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Mencetak...</span>
                        </>
                      ) : (
                        <span>Tes Cetak Struk</span>
                      )}
                    </button>
                  </div>

                  {printerError && (
                    <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px]">
                      {printerError}
                    </div>
                  )}

                  {/* Printer ke-2 (Opsional — Cetak Ganda Sekaligus) */}
                  <div className="pt-3 border-t border-slate-200 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-slate-800 block">
                          Printer Thermal ke-2 (Opsional — Cetak Ganda)
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Jika terhubung, 1 kali cetak struk otomatis keluar di Printer 1 &amp; Printer 2 sekaligus.
                        </span>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          printer2Status.connected
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            printer2Status.connected ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                        {printer2Status.connected
                          ? `Terhubung: ${printer2Status.printerName}`
                          : 'Belum Terhubung'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                        <button
                          type="button"
                          onClick={() => updatePrinterPrefs({ printer2Connection: 'usb' })}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 ${
                            (printerPrefs.printer2Connection || 'usb') === 'usb'
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          <Usb className="w-3.5 h-3.5" />
                          <span>USB</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => updatePrinterPrefs({ printer2Connection: 'bluetooth' })}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 ${
                            printerPrefs.printer2Connection === 'bluetooth'
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          <Bluetooth className="w-3.5 h-3.5" />
                          <span>Bluetooth</span>
                        </button>
                      </div>

                      {!printer2Status.connected ? (
                        <button
                          type="button"
                          disabled={isConnectingPrinter2}
                          onClick={handleConnectPrinter2}
                          className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5"
                        >
                          {isConnectingPrinter2 ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Menghubungkan...</span>
                            </>
                          ) : (
                            <>
                              <Printer className="w-3.5 h-3.5" />
                              <span>Hubungkan Printer 2</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleDisconnectPrinter2}
                          className="px-3 py-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-xs font-bold"
                        >
                          Putuskan Printer 2
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={!printer2Status.connected || isTestingPrinter2}
                        onClick={handleTestPrint2}
                        className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700 text-xs font-bold flex items-center gap-1.5"
                      >
                        {isTestingPrinter2 ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Mencetak...</span>
                          </>
                        ) : (
                          <span>Tes Cetak 2</span>
                        )}
                      </button>
                    </div>

                    {printer2Error && (
                      <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px]">
                        {printer2Error}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-200">
                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <span className="font-semibold text-slate-800 block">
                          Auto-Cetak Setelah Pembayaran
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Otomatis cetak begitu transaksi selesai
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        checked={printerPrefs.autoPrintReceipt}
                        onChange={(e) =>
                          updatePrinterPrefs({ autoPrintReceipt: e.target.checked })
                        }
                        className="w-4 h-4 accent-emerald-600"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <span className="font-semibold text-slate-800 block">
                          Buka Laci Kasir Otomatis (Tunai)
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Kirim sinyal cash drawer untuk pembayaran Tunai
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        checked={printerPrefs.autoOpenCashDrawer}
                        onChange={(e) =>
                          updatePrinterPrefs({ autoOpenCashDrawer: e.target.checked })
                        }
                        className="w-4 h-4 accent-emerald-600"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <span className="font-semibold text-slate-800 block">
                          Potong Kertas Otomatis (Auto-Cut)
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Untuk printer thermal 80mm dengan cutter otomatis
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        checked={printerPrefs.autoCutReceipt}
                        onChange={(e) =>
                          updatePrinterPrefs({ autoCutReceipt: e.target.checked })
                        }
                        className="w-4 h-4 accent-emerald-600"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>
          </div>
        </AccordionCard>

        {/* 4. QRIS Statis Toko */}
        <AccordionCard
          title="4. QRIS Pembayaran Toko (Statis)"
          subtitle="Foto barcode QRIS untuk ditampilkan di layar kasir"
          icon={<QrCode className="w-5 h-5 text-teal-600" />}
          badge={
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                formData.qrisImage
                  ? 'bg-teal-50 text-teal-700 border-teal-200'
                  : 'bg-slate-50 text-slate-500 border-slate-200'
              }`}
            >
              {formData.qrisImage ? 'Sudah Ada' : 'Belum Ada'}
            </span>
          }
          isOpen={openSections.qris}
          onToggle={() => toggleSection('qris')}
        >

          <div className="space-y-3 text-xs">
            <p className="text-slate-500">
              Upload foto kode QRIS toko Anda (BCA, GoPay, Dana, OVO, ShopeePay, Bank Mandiri, dll). Gambar ini akan otomatis muncul di layar kasir saat pelanggan memilih pembayaran QRIS agar bisa langsung di-scan.
            </p>

            <div className="flex flex-col sm:flex-row items-center gap-5 p-4 bg-slate-50 border border-slate-200 rounded-2xl">
              {/* Preview Box */}
              <div className="w-36 h-36 bg-white rounded-xl border border-slate-300 flex items-center justify-center p-2 shadow-xs shrink-0 overflow-hidden relative group">
                {formData.qrisImage ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={formData.qrisImage}
                    alt="QRIS Toko"
                    className="w-full h-full object-contain rounded-lg"
                  />
                ) : (
                  <div className="text-center p-2 text-slate-400">
                    <QrCode className="w-12 h-12 mx-auto stroke-1 mb-1 text-slate-300" />
                    <span className="text-[10px] block leading-tight font-medium">Belum ada QRIS</span>
                  </div>
                )}
              </div>

              {/* Upload Controls */}
              <div className="space-y-2.5 flex-1 w-full text-center sm:text-left">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleQrisUpload}
                  className="hidden"
                />

                <div className="flex flex-wrap items-center gap-2 justify-center sm:justify-start">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-teal-600 hover:bg-teal-700 active:scale-95 text-white rounded-xl font-bold text-xs transition-all shadow-xs"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{formData.qrisImage ? 'Ganti Foto QRIS' : 'Upload Foto QRIS Toko'}</span>
                  </button>

                  {formData.qrisImage && (
                    <button
                      type="button"
                      onClick={handleRemoveQris}
                      className="flex items-center gap-1 px-3 py-2 text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-xl font-semibold text-xs transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus Foto</span>
                    </button>
                  )}
                </div>

                <p className="text-[11px] text-slate-500">
                  Format yang didukung: <b>PNG, JPG, WebP</b> (Maksimal 3 MB). Pastikan barcode QRIS terlihat tajam dan jelas agar kamera pelanggan mudah membaca kode.
                </p>
              </div>
            </div>
          </div>
        </AccordionCard>

        {/* 5. Pengaturan Shift Kasir & Keuangan (Add-On advanced_reports) */}
        {settings?.unlockedFeatures?.includes('advanced_reports') && (
          <AccordionCard
            title="5. Operasional Shift Kasir & Keuangan"
            subtitle="Wajib buka shift & mode blind close"
            icon={<Clock className="w-5 h-5 text-emerald-600" />}
            badge={
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                ADD-ON AKTIF
              </span>
            }
            isOpen={openSections.shift}
            onToggle={() => toggleSection('shift')}
          >
            <div className="space-y-4">
              <label className="flex items-start justify-between gap-4 cursor-pointer">
                <div>
                  <div className="text-sm font-bold text-slate-800">Wajibkan Buka Shift Sebelum Transaksi</div>
                  <div className="text-xs text-slate-500">
                    Kasir harus membuka shift &amp; mengisi modal awal laci sebelum bisa memproses pembayaran di POS.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={formData.requireCashierShift === undefined ? true : Boolean(formData.requireCashierShift)}
                  onChange={(e) => setFormData({ ...formData, requireCashierShift: e.target.checked })}
                  className="mt-1 w-4 h-4 accent-emerald-600 rounded"
                />
              </label>

              <label className="flex items-start justify-between gap-4 cursor-pointer border-t border-slate-100 pt-4">
                <div>
                  <div className="text-sm font-bold text-slate-800">Blind Close Shift (Sembunyikan Ekspektasi Laci)</div>
                  <div className="text-xs text-slate-500">
                    Saat kasir menutup shift, estimasi uang sistem disembunyikan agar kasir menghitung uang fisik secara jujur.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(formData.blindCloseShift)}
                  onChange={(e) => setFormData({ ...formData, blindCloseShift: e.target.checked })}
                  className="mt-1 w-4 h-4 accent-emerald-600 rounded"
                />
              </label>
            </div>
          </AccordionCard>
        )}

      </form>

      {currentUser?.role === 'owner' && storeId && (
        <AccordionCard
          title="6. Manajemen Tim & Akun Kasir"
          subtitle="Tambah akun kasir / admin & atur PIN login"
          icon={<Users className="w-5 h-5 text-emerald-600" />}
          badge={
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
              Owner
            </span>
          }
          isOpen={openSections.team}
          onToggle={() => toggleSection('team')}
        >
          <TeamUsersCard
            currentUser={currentUser}
            storeId={storeId}
            settings={settings}
            onSaveSettings={onSaveSettings}
            isOnline={!isOfflineMode}
          />
        </AccordionCard>
      )}

      {/* Action Button */}
      <div className="flex justify-end pt-2 pb-6">
        <button
          type="submit"
          form="settings-form"
          className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow-md active:scale-95 transition-all"
        >
          <Save className="w-4 h-4" />
          <span>Simpan Perubahan</span>
        </button>
      </div>
    </div>
  );
};
