'use client';

import React, { useState, useEffect } from 'react';
import {
  CreditCard,
  Eye,
  EyeOff,
  Copy,
  Check,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { StoreSettings } from '../types/pos';

interface StoreMidtransCardProps {
  formData: StoreSettings;
  setFormData: React.Dispatch<React.SetStateAction<StoreSettings>>;
  storeId?: string;
}

export const StoreMidtransCard: React.FC<StoreMidtransCardProps> = ({
  formData,
  setFormData,
  storeId,
}) => {
  const [showServerKey, setShowServerKey] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('https://centpos.vercel.app/api/order/webhook');
  const [isTesting, setIsTesting] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      setWebhookUrl(`${window.location.origin}/api/order/webhook`);
    }
  }, []);

  const onlineEnabled = Boolean(formData.enableTableOnlinePayment);
  const isProduction = Boolean(formData.midtransIsProduction);

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestFeedback(null);
    try {
      const res = await fetch('/api/payment/midtrans/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId,
          isProduction,
          clientKey: formData.midtransClientKey || '',
          serverKey: formData.midtransServerKey || '',
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setTestFeedback({
          ok: true,
          message: data.message || 'Koneksi berhasil! Key Midtrans siap digunakan.',
        });
      } else {
        setTestFeedback({
          ok: false,
          message: data.error || 'Gagal memverifikasi key Midtrans.',
        });
      }
    } catch {
      setTestFeedback({
        ok: false,
        message: 'Terjadi gangguan jaringan saat menguji koneksi Midtrans.',
      });
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
      {/* Header Kartu */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
        <div className="flex items-center gap-2.5">
          <CreditCard className="w-5 h-5 text-emerald-600 shrink-0" />
          <div>
            <h3 className="font-bold text-sm text-slate-900">
              Pembayaran Online Mandiri (Midtrans)
            </h3>
            <p className="text-[11px] text-slate-500">
              Terima pembayaran QRIS, E-Wallet, &amp; Virtual Account langsung ke rekening Midtrans toko Anda.
            </p>
          </div>
        </div>

        {!onlineEnabled ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
            Nonaktif (Bayar di Kasir)
          </span>
        ) : isProduction ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            Aktif (Production)
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
            Mode Uji Coba (Sandbox)
          </span>
        )}
      </div>

      {/* Baris Pengaturan Utama: Toggle Aktif & Mode */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
          <div>
            <p className="font-bold text-slate-800">Aktifkan Bayar Online dari Meja</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Jika nonaktif, pesanan meja dibayar langsung di kasir.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={onlineEnabled}
            onClick={() => {
              setFormData((prev) => ({
                ...prev,
                enableTableOnlinePayment: !prev.enableTableOnlinePayment,
              }));
              setTestFeedback(null);
            }}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
              onlineEnabled ? 'bg-emerald-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${
                onlineEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div
          className={`p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 transition-opacity ${
            onlineEnabled ? '' : 'opacity-50 pointer-events-none'
          }`}
        >
          <div>
            <p className="font-bold text-slate-800">Environment Midtrans</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Pilih <b>Sandbox</b> (simulasi) atau <b>Production</b> (live).
            </p>
          </div>
          <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1 shrink-0 gap-1">
            <button
              type="button"
              onClick={() => {
                setFormData((prev) => ({ ...prev, midtransIsProduction: false }));
                setTestFeedback(null);
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                !isProduction
                  ? 'bg-amber-100 text-amber-800'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Sandbox
            </button>
            <button
              type="button"
              onClick={() => {
                setFormData((prev) => ({ ...prev, midtransIsProduction: true }));
                setTestFeedback(null);
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                isProduction
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Production
            </button>
          </div>
        </div>
      </div>

      {/* Form Key Midtrans */}
      {onlineEnabled ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Merchant ID <span className="text-slate-400 font-normal">(Opsional)</span>
              </label>
              <input
                type="text"
                placeholder="Contoh: G123456789"
                value={formData.midtransMerchantId || ''}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, midtransMerchantId: e.target.value }))
                }
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-hidden focus:ring-2 focus:ring-emerald-500 focus:bg-white"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Client Key *
              </label>
              <input
                type="text"
                placeholder={isProduction ? 'Mid-client-xxxxxxxxxxxx' : 'SB-Mid-client-xxxxxxxxxxxx'}
                value={formData.midtransClientKey || ''}
                onChange={(e) => {
                  setFormData((prev) => ({ ...prev, midtransClientKey: e.target.value }));
                  setTestFeedback(null);
                }}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-hidden focus:ring-2 focus:ring-emerald-500 focus:bg-white"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                <label className="font-semibold text-slate-700">
                  Server Key *
                </label>
                <span className="text-[11px] text-emerald-700 font-medium">
                  {formData.hasMidtransServerKey && !formData.midtransServerKey
                    ? `Tersimpan di server (${formData.midtransServerKeyMasked || '••••'})`
                    : 'Tersimpan aman di server (tidak dikirim ke browser)'}
                </span>
              </div>
              <div className="relative">
                <input
                  type={showServerKey ? 'text' : 'password'}
                  placeholder={
                    formData.hasMidtransServerKey
                      ? 'Biarkan kosong jika tidak ingin mengganti Server Key'
                      : isProduction
                      ? 'Mid-server-xxxxxxxxxxxx'
                      : 'SB-Mid-server-xxxxxxxxxxxx'
                  }
                  value={formData.midtransServerKey || ''}
                  onChange={(e) => {
                    setFormData((prev) => ({ ...prev, midtransServerKey: e.target.value }));
                    setTestFeedback(null);
                  }}
                  className="w-full pl-3.5 pr-24 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-hidden focus:ring-2 focus:ring-emerald-500 focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowServerKey(!showServerKey)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg transition-colors flex items-center gap-1"
                >
                  {showServerKey ? (
                    <>
                      <EyeOff className="w-3 h-3" />
                      <span>Sembunyikan</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3 h-3" />
                      <span>Lihat</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* URL Webhook */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-800">
                URL Webhook (Payment Notification URL)
              </span>
              <span className="text-[11px] text-slate-500">
                Salin &amp; tempel di Dashboard Midtrans toko Anda
              </span>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={webhookUrl}
                className="flex-1 px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-700 select-all focus:outline-hidden"
              />
              <button
                type="button"
                onClick={handleCopyWebhook}
                className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shrink-0 transition-colors flex items-center gap-1.5"
              >
                {copiedWebhook ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Tersalin!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin URL</span>
                  </>
                )}
              </button>
            </div>

            <details className="text-[11px] text-slate-600">
              <summary className="cursor-pointer font-semibold text-emerald-700 hover:underline select-none">
                Lihat panduan singkat setup di Dashboard Midtrans
              </summary>
              <ol className="list-decimal list-inside space-y-1 mt-2 text-slate-600 leading-relaxed">
                <li>Login ke <b>dashboard.midtrans.com</b> dengan akun Midtrans milik toko Anda.</li>
                <li>Pilih mode <b>Sandbox</b> atau <b>Production</b> di pojok kiri atas (samakan dengan pilihan di atas).</li>
                <li>Masuk ke <b>Settings → Access Keys</b>, salin <b>Client Key</b> &amp; <b>Server Key</b> ke form di atas.</li>
                <li>Masuk ke <b>Settings → Payment</b> (atau <b>Configuration</b> pada tampilan lama), tempel <b>URL Webhook</b> di atas ke kolom <b>Payment Notification URL</b> lalu klik Update.</li>
              </ol>
            </details>
          </div>

          {/* Baris Tes Koneksi */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs flex-1 min-w-[200px]">
              {testFeedback ? (
                <p
                  className={`font-semibold flex items-center gap-1.5 ${
                    testFeedback.ok ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {testFeedback.ok ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{testFeedback.message}</span>
                </p>
              ) : (
                <p className="text-slate-500">
                  Pastikan Client Key &amp; Server Key valid sebelum mengaktifkan QR meja.
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={isTesting}
              onClick={handleTestConnection}
              className="px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold transition-colors shrink-0 flex items-center gap-1.5 disabled:opacity-50"
            >
              {isTesting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isTesting ? 'Menguji koneksi...' : 'Tes Koneksi Midtrans'}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
          Pembayaran online dinonaktifkan. Pengunjung tetap bisa scan QR meja untuk memesan, lalu membayar langsung di kasir.
        </div>
      )}
    </div>
  );
};
